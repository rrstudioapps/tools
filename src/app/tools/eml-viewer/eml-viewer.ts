// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Lettura di un messaggio .eml (RFC 5322, MIME 2045-2047, 2231). Il messaggio è contenuto ostile: limiti
// su profondità, numero di parti e intestazioni; nulla viene mai eseguito. I byte viaggiano come «stringa binaria»
// (un carattere per byte), così indici e ricerche restano semplici.

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_DEPTH = 20;
export const MAX_PARTS = 500;
export const MAX_HEADERS = 2000;
export const MAX_HOPS = 100;
/** Oltre, un'intestazione viene troncata: serve solo a non bloccare la pagina. */
export const MAX_HEADER_CHARS = 16_000;

export type EmlError = 'empty' | 'msg' | 'notEmail' | 'tooBig';

export interface Header {
  name: string;
  value: string;
}

export interface Attachment {
  /** Nome ripulito, pronto per il download (vuoto se il messaggio non ne dà uno). */
  name: string;
  type: string;
  size: number;
  contentId: string;
  inline: boolean;
  bytes: Uint8Array;
}

export interface Hop {
  from: string;
  by: string;
  protocol: string;
  ip: string;
  /** Istante in ms, null se la data manca o non si legge. */
  time: number | null;
  /** Secondi dal passaggio precedente. */
  delay: number | null;
}

export interface AuthCheck {
  method: 'spf' | 'dkim' | 'dmarc';
  result: string;
  detail: string;
}

export interface AuthReport {
  server: string;
  checks: AuthCheck[];
}

export interface Email {
  headers: Header[];
  subject: string;
  from: string;
  to: string;
  cc: string;
  replyTo: string;
  date: string;
  text: string;
  html: string;
  attachments: Attachment[];
  hops: Hop[];
  auth: AuthReport[];
  encrypted: boolean;
  /** Superati i limiti di profondità o di numero di parti: qualcosa non è mostrato. */
  truncated: boolean;
}

// ---------------------------------------------------------------- byte e charset

export function toBinary(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}

export function fromBinary(bin: string): Uint8Array {
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
  return out;
}

/** Testo dai byte col charset dichiarato; se manca o è sconosciuto UTF-8, altrimenti windows-1252. */
export function decodeBytes(bytes: Uint8Array, charset: string): string {
  const label = charset.trim().toLowerCase();
  // us-ascii è spesso dichiarato a sproposito: si tratta come «non dichiarato»
  if (label !== '' && label !== 'us-ascii') {
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      /* charset sconosciuto */
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function decodeBase64(bin: string): Uint8Array {
  let s = bin.replace(/[^A-Za-z0-9+/=]/g, '');
  const pad = s.indexOf('=');
  if (pad >= 0) s = s.slice(0, pad);
  if (s.length % 4 === 1) s = s.slice(0, -1);
  return fromBinary(atob(s));
}

export function decodeQuotedPrintable(bin: string): Uint8Array {
  const s = bin
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => trimEndBlanks(line))
    .join('\r\n')
    .replace(/=\r\n/g, '')
    .replace(/=$/, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  return fromBinary(s);
}

/** Spazi e tab in coda, senza espressioni regolari che degenerano su righe lunghe di soli spazi. */
function trimEndBlanks(line: string): string {
  let end = line.length;
  while (end > 0 && (line[end - 1] === ' ' || line[end - 1] === '\t')) end--;
  return line.slice(0, end);
}

// ---------------------------------------------------------------- RFC 2047

const ENCODED_WORD = /=\?([^?\s]+)\?([bBqQ])\?([^?\s]*)\?=/g;

/** Decodifica le «encoded word»; gli spazi fra due parole codificate adiacenti si tolgono. */
export function decodeWords(value: string): string {
  let out = '';
  let last = 0;
  let pending = null as { charset: string; bytes: number[] } | null;
  const flush = () => {
    if (pending) out += decodeBytes(new Uint8Array(pending.bytes), pending.charset);
    pending = null;
  };
  for (const m of value.matchAll(ENCODED_WORD)) {
    const between = value.slice(last, m.index);
    if (!pending || /\S/.test(between)) {
      flush();
      out += between;
    }
    const charset = m[1].split('*')[0].toLowerCase();
    const bytes = m[2].toUpperCase() === 'B' ? decodeBase64(m[3]) : decodeQuotedPrintable(m[3].replace(/_/g, '=20'));
    const current = pending;
    // le parole con lo stesso charset si uniscono prima di decodificare (caratteri multibyte spezzati)
    if (current && current.charset === charset) {
      for (const b of bytes) current.bytes.push(b);
    } else {
      flush();
      pending = { charset, bytes: Array.from(bytes) };
    }
    last = m.index + m[0].length;
  }
  flush();
  return out + value.slice(last);
}

// ---------------------------------------------------------------- intestazioni e parametri

function splitHeaderBody(bin: string): { head: string; body: string } {
  if (bin.startsWith('\n')) return { head: '', body: bin.slice(1) };
  if (bin.startsWith('\r\n')) return { head: '', body: bin.slice(2) };
  const m = /\r?\n\r?\n/.exec(bin);
  return m ? { head: bin.slice(0, m.index), body: bin.slice(m.index + m[0].length) } : { head: bin, body: '' };
}

export function parseHeaders(head: string): Header[] {
  const out: { name: string; parts: string[] }[] = [];
  for (const line of head.split(/\r?\n/)) {
    if (/^[ \t]/.test(line)) {
      out[out.length - 1]?.parts.push(line);
      continue;
    }
    const m = /^([!-9;-~]+)[ \t]*:(.*)$/.exec(line);
    if (!m) continue; // righe senza «nome:» (es. «From » dei file mbox) si saltano
    if (out.length >= MAX_HEADERS) break;
    out.push({ name: m[1], parts: [m[2]] });
  }
  return out.map((h) => ({ name: h.name, value: decodeBytes(fromBinary(h.parts.join('').slice(0, MAX_HEADER_CHARS)), '').replace(/\t/g, ' ').trim() }));
}

export function headerValue(headers: readonly Header[], name: string): string {
  const n = name.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === n)?.value ?? '';
}

function splitParams(value: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quoted && c === '\\' && i + 1 < value.length) {
      cur += c + value[++i];
      continue;
    }
    if (c === '"') quoted = !quoted;
    if (c === ';' && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function unquote(v: string): string {
  const t = v.trim();
  return t.startsWith('"') ? t.slice(1, t.endsWith('"') && t.length > 1 ? -1 : undefined).replace(/\\(.)/g, '$1') : t;
}

/** Valore principale (minuscolo) e parametri, compresi continuazioni e charset di RFC 2231. */
export function parseParams(value: string): { value: string; params: Map<string, string> } {
  const [main, ...rest] = splitParams(value);
  const plain = new Map<string, string>();
  const extended = new Map<string, { index: number; encoded: boolean; value: string }[]>();
  for (const item of rest.slice(0, 200)) {
    const eq = item.indexOf('=');
    if (eq < 0) continue;
    const key = item.slice(0, eq).trim().toLowerCase();
    const raw = unquote(item.slice(eq + 1));
    const m = /^([^*]+)(?:\*(\d{1,3}))?(\*)?$/.exec(key);
    if (!m) continue;
    if (m[2] === undefined && !m[3]) {
      if (!plain.has(m[1])) plain.set(m[1], raw);
      continue;
    }
    const list = extended.get(m[1]) ?? [];
    list.push({ index: Number(m[2] ?? 0), encoded: !!m[3], value: raw });
    extended.set(m[1], list);
  }
  for (const [name, list] of extended) {
    list.sort((a, b) => a.index - b.index);
    let charset = '';
    let bin = '';
    list.forEach((piece, i) => {
      let v = piece.value;
      if (i === 0 && piece.encoded) {
        const c = /^([^']*)'[^']*'(.*)$/.exec(v);
        if (c) {
          charset = c[1];
          v = c[2];
        }
      }
      const bytes = toBinary(new TextEncoder().encode(v));
      bin += piece.encoded ? bytes.replace(/%([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))) : bytes;
    });
    plain.set(name, decodeBytes(fromBinary(bin), charset));
  }
  return { value: main.trim().toLowerCase(), params: plain };
}

// ---------------------------------------------------------------- nomi e testo mostrato

const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** I comandi di direzione del testo possono travestire nomi ed estensioni: si sostituiscono con «_». */
export function neutralizeBidi(s: string): string {
  return s.replace(BIDI, '_');
}

export function cleanFileName(name: string): string {
  const s = neutralizeBidi(name)
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  if (s.length <= 150) return s;
  const dot = s.lastIndexOf('.');
  const ext = dot > 0 && s.length - dot <= 16 ? s.slice(dot) : '';
  return s.slice(0, 150 - ext.length) + ext;
}

const RISKY = new Set(
  'exe scr com pif bat cmd msi msp js jse vbs vbe wsf wsh ps1 hta jar lnk url reg iso img vhd cpl dll apk app dmg sh html htm shtml xhtml svg docm xlsm pptm xlam one'.split(' '),
);

/** Estensioni che, aperte, possono eseguire codice o mostrare pagine ingannevoli. */
export function isRiskyName(name: string): boolean {
  const dot = name.lastIndexOf('.');
  return dot >= 0 && RISKY.has(name.slice(dot + 1).toLowerCase().replace(/[ .]+$/, ''));
}

const EXTENSIONS: Record<string, string> = {
  'text/plain': 'txt', 'text/html': 'html', 'text/calendar': 'ics', 'text/csv': 'csv', 'message/rfc822': 'eml', 'application/pdf': 'pdf',
  'application/zip': 'zip', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'application/pgp-signature': 'asc',
};

export function extensionFor(type: string): string {
  return EXTENSIONS[type] ?? 'bin';
}

// ---------------------------------------------------------------- MIME

/** Divide il corpo di un multipart; preambolo ed epilogo si ignorano. */
export function splitMultipart(body: string, boundary: string, max = MAX_PARTS): string[] {
  const delim = '--' + boundary;
  const parts: string[] = [];
  let start = -1;
  let at = body.indexOf(delim);
  while (at >= 0) {
    // il delimitatore vale solo a inizio riga: controllarlo prima di cercare la fine evita scansioni ripetute
    if (at === 0 || body[at - 1] === '\n') {
      let end = body.indexOf('\n', at + delim.length);
      if (end < 0) end = body.length;
      const tail = body.slice(at + delim.length, end);
      if (/^(--)?[ \t\r]*$/.test(tail)) {
        if (start >= 0) {
          // l'a capo prima del delimitatore fa parte del delimitatore
          let stop = at > 0 ? at - 1 : 0;
          if (body[stop - 1] === '\r') stop--;
          parts.push(body.slice(start, Math.max(start, stop)));
          start = -1;
          if (parts.length >= max) return parts;
        }
        if (tail.startsWith('--')) return parts;
        start = end + 1;
      }
    }
    at = body.indexOf(delim, at + delim.length);
  }
  if (start >= 0 && start < body.length) parts.push(body.slice(start)); // messaggio troncato
  return parts;
}

interface Collected {
  text: string[];
  html: string[];
  attachments: Attachment[];
  parts: number;
  encrypted: boolean;
  truncated: boolean;
}

function decodeTransfer(body: string, encoding: string): Uint8Array {
  const e = encoding.trim().toLowerCase();
  if (e === 'base64') return decodeBase64(body);
  if (e === 'quoted-printable') return decodeQuotedPrintable(body);
  return fromBinary(body);
}

function walk(headers: Header[], body: string, depth: number, defaultType: string, out: Collected): void {
  if (++out.parts > MAX_PARTS) {
    out.truncated = true;
    return;
  }
  const ct = parseParams(headerValue(headers, 'content-type') || defaultType);
  const type = ct.value.includes('/') ? ct.value : 'text/plain';
  const cd = parseParams(headerValue(headers, 'content-disposition'));
  if (type === 'multipart/encrypted' || /^application\/(x-)?pkcs7-mime$/.test(type)) out.encrypted = true;

  if (type.startsWith('multipart/')) {
    const boundary = ct.params.get('boundary');
    if (boundary) {
      if (depth >= MAX_DEPTH) {
        out.truncated = true;
        return;
      }
      const parts = splitMultipart(body, boundary, MAX_PARTS + 1);
      for (const part of parts) {
        const { head, body: inner } = splitHeaderBody(part);
        walk(parseHeaders(head), inner, depth + 1, type === 'multipart/digest' ? 'message/rfc822' : 'text/plain', out);
        if (out.truncated && out.parts > MAX_PARTS) return;
      }
      if (parts.length > 0) return;
    }
  }

  const rawName = decodeWords(cd.params.get('filename') || ct.params.get('name') || '');
  const bytes = decodeTransfer(body, headerValue(headers, 'content-transfer-encoding'));
  const isBody = (type === 'text/plain' || type === 'text/html') && cd.value !== 'attachment' && (!rawName || cd.value === 'inline');
  if (isBody) {
    const s = decodeBytes(bytes, ct.params.get('charset') ?? '').replace(/\r\n?/g, '\n');
    (type === 'text/html' ? out.html : out.text).push(s);
    return;
  }
  const contentId = headerValue(headers, 'content-id').replace(/^<|>$/g, '');
  out.attachments.push({
    name: cleanFileName(rawName),
    type,
    size: bytes.length,
    contentId,
    inline: cd.value === 'inline' || (cd.value !== 'attachment' && contentId !== ''),
    bytes,
  });
}

// ---------------------------------------------------------------- Received e Authentication-Results

/** Toglie i commenti fra parentesi, anche annidati. */
export function stripComments(s: string): string {
  let out = '';
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) {
      if (depth === 0) out += c + s[i + 1];
      i++;
      continue;
    }
    if (c === '"' && depth === 0) quoted = !quoted;
    if (!quoted && c === '(') {
      if (depth++ === 0) out += ' ';
    } else if (!quoted && c === ')' && depth > 0) depth--;
    else if (depth === 0) out += c;
  }
  return out;
}

/** Passaggi nell'ordine di percorrenza (il primo è il più vecchio): in testa al messaggio c'è l'ultimo. */
export function parseReceived(headers: readonly Header[]): Hop[] {
  const lines = headers.filter((h) => h.name.toLowerCase() === 'received').slice(0, MAX_HOPS);
  const hops = lines.reverse().map((h) => {
    const semi = h.value.lastIndexOf(';');
    const trace = semi >= 0 ? h.value.slice(0, semi) : h.value;
    const clean = ` ${stripComments(trace)} `;
    const word = (key: string) => new RegExp(`\\s${key}\\s+([^\\s;]+)`, 'i').exec(clean)?.[1] ?? '';
    const time = semi >= 0 ? Date.parse(stripComments(h.value.slice(semi + 1)).trim()) : NaN;
    return {
      from: word('from'),
      by: word('by'),
      protocol: word('with'),
      ip: /\[(?:IPv6:)?([0-9a-fA-F.:]{3,45})\]/.exec(trace)?.[1] ?? '',
      time: Number.isNaN(time) ? null : time,
      delay: null as number | null,
    };
  });
  let prev: number | null = null;
  for (const hop of hops) {
    if (hop.time !== null && prev !== null) hop.delay = Math.round((hop.time - prev) / 1000);
    if (hop.time !== null) prev = hop.time;
  }
  return hops;
}

/** Esiti dichiarati dai server (RFC 8601): si leggono, non si verificano. */
export function parseAuthResults(headers: readonly Header[]): AuthReport[] {
  const out: AuthReport[] = [];
  for (const h of headers) {
    const name = h.name.toLowerCase();
    if (name === 'authentication-results') {
      const [server, ...items] = stripComments(h.value).split(';');
      const checks: AuthCheck[] = [];
      // alcuni server omettono il nome e partono subito col primo esito
      for (const item of server.includes('=') ? [server, ...items] : items) {
        const m = /^\s*(spf|dkim|dmarc)\s*=\s*([a-z]+)(.*)$/is.exec(item);
        if (!m) continue;
        const detail = [...m[3].matchAll(/\b(?:header\.(?:d|i|from)|smtp\.(?:mailfrom|helo))\s*=\s*("[^"]*"|[^\s;]+)/gi)]
          .map((p) => p[0].replace(/\s+/g, ''))
          .join(' ');
        checks.push({ method: m[1].toLowerCase() as AuthCheck['method'], result: m[2].toLowerCase(), detail });
      }
      if (checks.length > 0) out.push({ server: server.includes('=') ? '' : server.trim().split(/\s+/)[0] ?? '', checks });
    } else if (name === 'received-spf') {
      const m = /^\s*([a-z]+)/i.exec(h.value);
      if (m) out.push({ server: 'Received-SPF', checks: [{ method: 'spf', result: m[1].toLowerCase(), detail: '' }] });
    }
    if (out.length >= 20) break;
  }
  return out;
}

// ---------------------------------------------------------------- messaggio

const KNOWN = ['from', 'to', 'subject', 'date', 'received', 'mime-version', 'content-type', 'message-id', 'return-path', 'delivered-to'];

export function parseEmail(bytes: Uint8Array): { ok: true; email: Email } | { ok: false; error: EmlError } {
  if (bytes.length === 0) return { ok: false, error: 'empty' };
  if (bytes.length > MAX_FILE_BYTES) return { ok: false, error: 'tooBig' };
  // documento OLE: è il formato .msg di Outlook
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return { ok: false, error: 'msg' };
  let bin = toBinary(bytes);
  if (bin.startsWith('\xef\xbb\xbf')) bin = bin.slice(3);
  if (!bin.includes('\n')) bin = bin.replace(/\r/g, '\n');
  const { head, body } = splitHeaderBody(bin.replace(/^(\r?\n)+/, ''));
  const headers = parseHeaders(head);
  if (!headers.some((h) => KNOWN.includes(h.name.toLowerCase()))) return { ok: false, error: 'notEmail' };

  const out: Collected = { text: [], html: [], attachments: [], parts: 0, encrypted: false, truncated: false };
  walk(headers, body, 0, 'text/plain', out);
  const shown = (name: string) => neutralizeBidi(decodeWords(headerValue(headers, name)));
  return {
    ok: true,
    email: {
      headers: headers.map((h) => ({ name: h.name, value: neutralizeBidi(decodeWords(h.value)) })),
      subject: shown('subject'),
      from: shown('from'),
      to: shown('to'),
      cc: shown('cc'),
      replyTo: shown('reply-to'),
      date: shown('date'),
      text: out.text.join('\n\n'),
      html: out.html.join('\n'),
      attachments: out.attachments,
      hops: parseReceived(headers),
      auth: parseAuthResults(headers),
      encrypted: out.encrypted,
      truncated: out.truncated,
    },
  };
}
