// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Abbreviazioni standard dei 32 caratteri di controllo (0–31); il 127 è DEL. */
export const CONTROL_NAMES = [
  'NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL', 'BS', 'HT', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI',
  'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB', 'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US',
] as const;

export type CodeBase = 'dec' | 'hex' | 'oct' | 'bin';
const RADIX: Record<CodeBase, number> = { dec: 10, hex: 16, oct: 8, bin: 2 };

/** Limiti: per non bloccare il browser con testi o elenchi di codici enormi. */
export const MAX_TEXT_CHARS = 500;
export const MAX_CODES = 500;
const MAX_CODE_POINT = 0x10ffff;

export interface AsciiRow {
  code: number;
  dec: string;
  /** 2 cifre maiuscole. */
  hex: string;
  /** 3 cifre. */
  oct: string;
  /** 8 cifre. */
  bin: string;
  /** Il carattere vero (anche di controllo), da copiare. */
  char: string;
  /** Il carattere da mostrare: i controlli e lo spazio hanno un simbolo visibile. */
  display: string;
  /** Abbreviazione (NUL, LF, DEL, SP) oppure stringa vuota per i caratteri stampabili. */
  name: string;
  control: boolean;
}

/** Nome abbreviato di un codice ASCII (controlli, DEL, SP); '' per gli altri. */
export function asciiName(code: number): string {
  if (code >= 0 && code < 32) return CONTROL_NAMES[code];
  if (code === 32) return 'SP';
  if (code === 127) return 'DEL';
  return '';
}

/** Simbolo visibile: le «Control Pictures» Unicode (U+2400…) per i controlli, spazio e DEL; "·" per gli invisibili non ASCII. */
export function displayChar(cp: number): string {
  if (cp < 32) return String.fromCodePoint(0x2400 + cp);
  if (cp === 32) return '␠';
  if (cp === 127) return '␡';
  if (/[\p{Cc}\p{Cf}\p{Z}\p{Cn}\p{Cs}\p{Co}]/u.test(String.fromCodePoint(cp))) return '·';
  return String.fromCodePoint(cp);
}

/** Le 128 righe della tabella ASCII. */
export function asciiRows(): AsciiRow[] {
  return Array.from({ length: 128 }, (_, code) => ({
    code,
    dec: String(code),
    hex: code.toString(16).toUpperCase().padStart(2, '0'),
    oct: code.toString(8).padStart(3, '0'),
    bin: code.toString(2).padStart(8, '0'),
    char: String.fromCharCode(code),
    display: displayChar(code),
    name: asciiName(code),
    control: code < 32 || code === 127,
  }));
}

/**
 * Interpreta un singolo codice: con prefisso (0x, U+, 0b, 0o) usa quello, altrimenti la base indicata.
 * Restituisce null se non è un intero non negativo valido nella base (nessun segno, nessun decimale).
 */
export function parseCode(token: string, base: CodeBase): number | null {
  let t = token.trim();
  let b = RADIX[base];
  const m = t.match(/^(0x|u\+|0b|0o)/i);
  if (m) {
    const p = m[0].toLowerCase();
    b = p === '0b' ? 2 : p === '0o' ? 8 : 16;
    t = t.slice(p.length);
  }
  const digits = '0123456789abcdef'.slice(0, b);
  if (t === '' || ![...t.toLowerCase()].every((c) => digits.includes(c))) return null;
  const n = parseInt(t, b);
  return Number.isSafeInteger(n) ? n : null;
}

export type CodesResult =
  | { ok: true; text: string; codes: number[] }
  | { ok: false; error: 'empty' | 'invalid' | 'range' | 'surrogate' | 'tooMany'; token: string };

/** Elenco di codici (separati da spazio, virgola o punto e virgola) → testo. */
export function codesToText(input: string, base: CodeBase): CodesResult {
  const tokens = input.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length === 0) return { ok: false, error: 'empty', token: '' };
  if (tokens.length > MAX_CODES) return { ok: false, error: 'tooMany', token: '' };
  const codes: number[] = [];
  for (const token of tokens) {
    const n = parseCode(token, base);
    if (n === null) return { ok: false, error: 'invalid', token };
    if (n > MAX_CODE_POINT) return { ok: false, error: 'range', token };
    if (n >= 0xd800 && n <= 0xdfff) return { ok: false, error: 'surrogate', token };
    codes.push(n);
  }
  return { ok: true, text: String.fromCodePoint(...codes), codes };
}

export interface CharInfo {
  char: string;
  display: string;
  cp: number;
  /** "U+0041" (almeno 4 cifre). */
  unicode: string;
  /** Byte UTF-8 in esadecimale, separati da spazio ("E2 82 AC"). */
  utf8: string;
  /** Quanti byte occupa in UTF-8. */
  bytes: number;
}

const encoder = new TextEncoder();

/** Byte UTF-8 di un punto di codice, in esadecimale maiuscolo. */
export function utf8Hex(cp: number): string {
  return [...encoder.encode(String.fromCodePoint(cp))].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

/** Un testo → una riga per punto di codice (non per unità UTF-16: le emoji sono un solo carattere). Al massimo MAX_TEXT_CHARS. */
export function textToInfo(text: string): { items: CharInfo[]; truncated: boolean } {
  const all = Array.from(text);
  const items = all.slice(0, MAX_TEXT_CHARS).map((char) => {
    const cp = char.codePointAt(0) as number;
    return {
      char,
      display: displayChar(cp),
      cp,
      unicode: 'U+' + cp.toString(16).toUpperCase().padStart(4, '0'),
      utf8: utf8Hex(cp),
      bytes: encoder.encode(char).length,
    };
  });
  return { items, truncated: all.length > MAX_TEXT_CHARS };
}

/**
 * Filtro della tabella. Una riga corrisponde se la ricerca è: il carattere stesso, il codice decimale
 * (o con prefisso 0x/U+/0b/0o), il nome abbreviato (anche parziale, da 2 lettere) o una parola della descrizione tradotta.
 */
export function filterRows(rows: AsciiRow[], query: string, describe: (code: number) => string = () => ''): AsciiRow[] {
  const q = query.trim();
  if (q === '') return query.length === 1 ? rows.filter((r) => r.char === query) : rows;
  const lq = q.toLowerCase();
  const numeric = /^(0x|u\+|0b|0o)/i.test(q) || /^\d+$/.test(q) ? parseCode(q, 'dec') : null;
  return rows.filter((r) => {
    if (r.char === q || (numeric !== null && r.code === numeric)) return true;
    if (lq.length < 2) return false;
    return r.name.toLowerCase().includes(lq) || describe(r.code).toLowerCase().includes(lq);
  });
}
