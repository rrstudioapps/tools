// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura: codifica e decodifica Base16, Base32 (RFC 4648, hex-extended, Crockford), Base58, Base58Check, Ascii85 e Z85. */

export type Variant = 'base16' | 'base32' | 'base32hex' | 'crockford' | 'base58' | 'base58check' | 'ascii85' | 'z85';
export const VARIANTS: readonly Variant[] = ['base16', 'base32', 'base32hex', 'crockford', 'base58', 'base58check', 'ascii85', 'z85'];

/** Limite dei dati in ingresso (10 MB). */
export const MAX_BYTES = 10 * 1024 * 1024;
/** Base58 è quadratico: oltre questa dimensione il browser resterebbe bloccato. */
export const BASE58_MAX_BYTES = 20_000;

export type ErrorCode =
  | 'invalid-char' | 'length' | 'padding' | 'checksum' | 'overflow' | 'too-big' | 'z85-length' | 'z-position' | 'hex-odd' | 'hex-char';

export interface CodecError {
  ok: false;
  error: ErrorCode;
  /** Posizione (da 1) del carattere in ingresso, se ha senso. */
  pos?: number;
  char?: string;
}
export type Result<T> = { ok: true; value: T } | CodecError;

export interface EncodeOptions {
  /** Base32: aggiunge il riempimento `=` (Crockford non lo usa mai). */
  pad?: boolean;
  /** Ascii85: racchiude il risultato fra `<~` e `~>`. */
  wrap?: boolean;
  /** A capo ogni N caratteri (0 = mai). */
  lineWidth?: number;
}

export const ALPHABETS = {
  base32: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
  base32hex: '0123456789ABCDEFGHIJKLMNOPQRSTUV',
  crockford: '0123456789ABCDEFGHJKMNPQRSTVWXYZ',
  base58: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
  z85: '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#',
} as const;

const fail = (error: ErrorCode, pos?: number, char?: string): CodecError => ({ ok: false, error, pos, char });

/** Simboli dell'input senza spazi e a capo, ciascuno con la posizione (da 1) nel testo originale. */
function symbols(text: string): { ch: string; pos: number }[] {
  const out: { ch: string; pos: number }[] = [];
  let i = 0;
  for (const ch of text) {
    i++;
    if (!/\s/u.test(ch)) out.push({ ch, pos: i });
  }
  return out;
}

/** Maiuscole solo per le lettere ASCII: `toUpperCase` trasformerebbe anche «ſ» in S e «ﬆ» in ST, accettando caratteri non validi. */
const upperAscii = (ch: string): string => (/^[a-z]$/.test(ch) ? ch.toUpperCase() : ch);

export const LINE_WIDTHS: readonly number[] = [0, 64, 76];
/** Larghezza di riga fra quelle offerte (un link condiviso potrebbe contenerne altre). */
export const lineWidthOption = (n: number): number => (LINE_WIDTHS.includes(n) ? n : 0);

export function wrapLines(text: string, width: number): string {
  if (!width || width < 1 || text.length <= width) return text;
  const lines: string[] = [];
  for (let i = 0; i < text.length; i += width) lines.push(text.slice(i, i + width));
  return lines.join('\n');
}

// ---------- Base16 ----------

export function encodeBase16(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += (b < 16 ? '0' : '') + b.toString(16);
  return s.toUpperCase();
}

export function decodeBase16(text: string): Result<Uint8Array> {
  const syms = symbols(text);
  for (const { ch, pos } of syms) if (!/[0-9a-fA-F]/.test(ch)) return fail('invalid-char', pos, ch);
  if (syms.length % 2) return fail('length');
  const out = new Uint8Array(syms.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(syms[2 * i].ch + syms[2 * i + 1].ch, 16);
  return { ok: true, value: out };
}

/** Legge l'input "esadecimale" dell'utente: ammessi spazi, a capo, due punti, virgole e prefissi 0x. */
export function parseHexInput(text: string): Result<Uint8Array> {
  const cleaned: string[] = [];
  let i = 0;
  let prev = '';
  for (const ch of text) {
    i++;
    if (/[\s:,;-]/u.test(ch)) { prev = ''; continue; }
    if ((ch === 'x' || ch === 'X') && prev === '0' && cleaned.length % 2 === 1) {
      cleaned.pop(); // "0x": toglie lo zero appena letto
      prev = '';
      continue;
    }
    if (!/[0-9a-fA-F]/.test(ch)) return fail('hex-char', i, ch);
    cleaned.push(ch);
    prev = ch;
  }
  if (cleaned.length % 2) return fail('hex-odd');
  const out = new Uint8Array(cleaned.length / 2);
  for (let k = 0; k < out.length; k++) out[k] = parseInt(cleaned[2 * k] + cleaned[2 * k + 1], 16);
  return { ok: true, value: out };
}

// ---------- Base32 ----------

function encodeBase32(bytes: Uint8Array, alphabet: string, pad: boolean): string {
  let out = '';
  let bits = 0;
  let acc = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(acc >>> (bits - 5)) & 31];
      bits -= 5;
    }
    acc &= (1 << bits) - 1;
  }
  if (bits > 0) out += alphabet[(acc << (5 - bits)) & 31];
  if (pad) while (out.length % 8) out += '=';
  return out;
}

function decodeBase32(text: string, alphabet: string, crockford: boolean): Result<Uint8Array> {
  const syms = symbols(text);
  const values: number[] = [];
  let padStart = -1;
  for (let i = 0; i < syms.length; i++) {
    let { ch } = syms[i];
    if (ch === '=' && !crockford) {
      if (padStart < 0) padStart = i;
      continue;
    }
    if (padStart >= 0) return fail('padding', syms[i].pos, ch);
    if (crockford) {
      if (ch === '-') continue;
      ch = upperAscii(ch);
      if (ch === 'O') ch = '0';
      else if (ch === 'I' || ch === 'L') ch = '1';
    } else ch = upperAscii(ch);
    const v = alphabet.indexOf(ch);
    if (v < 0) return fail('invalid-char', syms[i].pos, syms[i].ch);
    values.push(v);
  }
  if (padStart >= 0 && syms.length % 8 !== 0) return fail('padding');
  if (padStart >= 0 && syms.length - padStart > 6) return fail('padding');
  // con n simboli in coda (mod 8) ammessi solo 0, 2, 4, 5, 7
  if (![0, 2, 4, 5, 7].includes(values.length % 8)) return fail('length');
  const out: number[] = [];
  let bits = 0;
  let acc = 0;
  for (const v of values) {
    acc = (acc << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out.push((acc >>> (bits - 8)) & 255);
      bits -= 8;
    }
    acc &= (1 << bits) - 1;
  }
  return { ok: true, value: Uint8Array.from(out) };
}

// ---------- Base58 ----------

export function encodeBase58(bytes: Uint8Array): Result<string> {
  if (bytes.length > BASE58_MAX_BYTES) return fail('too-big');
  return { ok: true, value: base58(bytes) };
}

/** Senza limite: Base58Check lo controlla sul payload, prima di aggiungere i 4 byte. */
function base58(bytes: Uint8Array): string {
  const digits: number[] = []; // cifre in base 58, meno significativa per prima
  for (const b of bytes) {
    let carry = b;
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) out += '1';
  for (let i = digits.length - 1; i >= 0; i--) out += ALPHABETS.base58[digits[i]];
  return out;
}

export function decodeBase58(text: string): Result<Uint8Array> {
  const syms = symbols(text);
  if (syms.length > Math.ceil(BASE58_MAX_BYTES * 1.4)) return fail('too-big');
  const bytes: number[] = []; // meno significativo per primo
  for (const { ch, pos } of syms) {
    const v = ALPHABETS.base58.indexOf(ch);
    if (v < 0) return fail('invalid-char', pos, ch);
    let carry = v;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 255;
      carry >>>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 255);
      carry >>>= 8;
    }
  }
  let zeros = 0;
  while (zeros < syms.length && syms[zeros].ch === '1') zeros++;
  const out = new Uint8Array(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) out[out.length - 1 - i] = bytes[i];
  return { ok: true, value: out };
}

// ---------- Base58Check ----------

export type Sha256 = (data: Uint8Array) => Promise<Uint8Array>;

/** SHA-256 con WebCrypto. */
export const webSha256: Sha256 = async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', data as BufferSource));

async function checksum(payload: Uint8Array, sha: Sha256): Promise<Uint8Array> {
  return (await sha(await sha(payload))).slice(0, 4);
}

/** Il payload comprende già l'eventuale byte di versione; si aggiungono 4 byte di controllo (doppio SHA-256). */
export async function encodeBase58Check(payload: Uint8Array, sha: Sha256 = webSha256): Promise<Result<string>> {
  if (payload.length > BASE58_MAX_BYTES) return fail('too-big');
  const full = new Uint8Array(payload.length + 4);
  full.set(payload);
  full.set(await checksum(payload, sha), payload.length);
  return { ok: true, value: base58(full) };
}

export async function decodeBase58Check(text: string, sha: Sha256 = webSha256): Promise<Result<Uint8Array>> {
  const r = decodeBase58(text);
  if (!r.ok) return r;
  if (r.value.length < 4) return fail('length');
  const payload = r.value.slice(0, -4);
  const given = r.value.slice(-4);
  const expected = await checksum(payload, sha);
  if (given.some((b, i) => b !== expected[i])) return fail('checksum');
  return { ok: true, value: payload };
}

// ---------- Ascii85 e Z85 ----------

function encode85(bytes: Uint8Array, alphabetAt: (v: number) => string, useZ: boolean): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 4) {
    const n = Math.min(4, bytes.length - i);
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + (k < n ? bytes[i + k] : 0);
    if (useZ && n === 4 && v === 0) {
      out += 'z';
      continue;
    }
    const group: string[] = [];
    for (let k = 0; k < 5; k++) {
      group.unshift(alphabetAt(v % 85));
      v = Math.floor(v / 85);
    }
    out += group.slice(0, n + 1).join('');
  }
  return out;
}

export function encodeAscii85(bytes: Uint8Array, wrap = false): string {
  const s = encode85(bytes, (v) => String.fromCharCode(33 + v), true);
  return wrap ? `<~${s}~>` : s;
}

export function decodeAscii85(text: string): Result<Uint8Array> {
  let syms = symbols(text);
  // delimitatori facoltativi <~ ... ~>
  if (syms.length >= 2 && syms[0].ch === '<' && syms[1].ch === '~') syms = syms.slice(2);
  if (syms.length >= 2 && syms[syms.length - 2].ch === '~' && syms[syms.length - 1].ch === '>') syms = syms.slice(0, -2);
  const out: number[] = [];
  let group: number[] = [];
  const flush = (partial: number): CodecError | null => {
    let v = 0;
    for (let k = 0; k < 5; k++) v = v * 85 + (k < group.length ? group[k] : 84);
    if (v > 0xffffffff) return fail('overflow');
    for (let k = 0; k < partial; k++) out.push((v >>> (24 - 8 * k)) & 255);
    group = [];
    return null;
  };
  for (const { ch, pos } of syms) {
    if (ch === 'z') {
      if (group.length) return fail('z-position', pos, ch);
      out.push(0, 0, 0, 0);
      continue;
    }
    const c = ch.charCodeAt(0);
    if (ch.length !== 1 || c < 33 || c > 117) return fail('invalid-char', pos, ch);
    group.push(c - 33);
    if (group.length === 5) {
      const e = flush(4);
      if (e) return { ...e, pos, char: ch };
    }
  }
  if (group.length === 1) return fail('length');
  if (group.length > 1) {
    const e = flush(group.length - 1);
    if (e) return e;
  }
  return { ok: true, value: Uint8Array.from(out) };
}

export function encodeZ85(bytes: Uint8Array): Result<string> {
  if (bytes.length % 4) return fail('z85-length');
  return { ok: true, value: encode85(bytes, (v) => ALPHABETS.z85[v], false) };
}

export function decodeZ85(text: string): Result<Uint8Array> {
  const syms = symbols(text);
  for (const { ch, pos } of syms) if (ALPHABETS.z85.indexOf(ch) < 0) return fail('invalid-char', pos, ch);
  if (syms.length % 5) return fail('z85-length');
  const out = new Uint8Array((syms.length / 5) * 4);
  for (let i = 0; i < syms.length; i += 5) {
    let v = 0;
    for (let k = 0; k < 5; k++) v = v * 85 + ALPHABETS.z85.indexOf(syms[i + k].ch);
    if (v > 0xffffffff) return fail('overflow', syms[i].pos, syms[i].ch);
    const o = (i / 5) * 4;
    for (let k = 0; k < 4; k++) out[o + k] = (v >>> (24 - 8 * k)) & 255;
  }
  return { ok: true, value: out };
}

// ---------- Interfaccia unica ----------

export async function encode(variant: Variant, bytes: Uint8Array, opts: EncodeOptions = {}): Promise<Result<string>> {
  if (bytes.length > MAX_BYTES) return fail('too-big');
  let r: Result<string>;
  switch (variant) {
    case 'base16': r = { ok: true, value: encodeBase16(bytes) }; break;
    case 'base32': r = { ok: true, value: encodeBase32(bytes, ALPHABETS.base32, !!opts.pad) }; break;
    case 'base32hex': r = { ok: true, value: encodeBase32(bytes, ALPHABETS.base32hex, !!opts.pad) }; break;
    case 'crockford': r = { ok: true, value: encodeBase32(bytes, ALPHABETS.crockford, false) }; break;
    case 'base58': r = encodeBase58(bytes); break;
    case 'base58check': r = await encodeBase58Check(bytes); break;
    case 'ascii85': r = { ok: true, value: encodeAscii85(bytes, !!opts.wrap) }; break;
    case 'z85': r = encodeZ85(bytes); break;
  }
  return r.ok ? { ok: true, value: wrapLines(r.value, opts.lineWidth ?? 0) } : r;
}

export async function decode(variant: Variant, text: string): Promise<Result<Uint8Array>> {
  if (text.length > MAX_BYTES * 2) return fail('too-big');
  let r: Result<Uint8Array>;
  switch (variant) {
    case 'base16': r = decodeBase16(text); break;
    case 'base32': r = decodeBase32(text, ALPHABETS.base32, false); break;
    case 'base32hex': r = decodeBase32(text, ALPHABETS.base32hex, false); break;
    case 'crockford': r = decodeBase32(text, ALPHABETS.crockford, true); break;
    case 'base58': r = decodeBase58(text); break;
    case 'base58check': r = await decodeBase58Check(text); break;
    case 'ascii85': r = decodeAscii85(text); break;
    case 'z85': r = decodeZ85(text); break;
  }
  if (r.ok && r.value.length > MAX_BYTES) return fail('too-big');
  return r;
}

/** Byte → testo UTF-8, oppure null se non è UTF-8 valido. */
export function bytesToUtf8(bytes: Uint8Array): string | null {
  try {
    // ignoreBOM: il BOM è un dato come gli altri, non va tolto dal risultato
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}
