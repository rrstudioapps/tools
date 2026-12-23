// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura del visualizzatore esadecimale: righe, ricerca, offset, magic number e interpretazione dei byte. */

export const BYTES_PER_ROW = 16;
/** Limite di lettura del file (16 MB). */
export const MAX_FILE_BYTES = 16 * 1024 * 1024;
/** Righe mostrate insieme (una "pagina"): il resto non viene creato nel DOM. */
export const PAGE_ROWS = 128;
export const PAGE_BYTES = PAGE_ROWS * BYTES_PER_ROW;

export const rowCount = (length: number): number => Math.ceil(length / BYTES_PER_ROW);
export const pageCount = (length: number): number => Math.max(1, Math.ceil(length / PAGE_BYTES));

/** Offset in esadecimale con almeno 8 cifre. */
export function formatOffset(n: number, upper = true): string {
  const s = n.toString(16).padStart(8, '0');
  return upper ? s.toUpperCase() : s;
}

export function formatByte(b: number, upper = true): string {
  const s = (b < 16 ? '0' : '') + b.toString(16);
  return upper ? s.toUpperCase() : s;
}

/** Carattere ASCII stampabile, altrimenti un punto. */
export function asciiChar(b: number): string {
  return b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.';
}

export interface Cell {
  index: number;
  hex: string;
  ch: string;
}
export interface Row {
  offset: string;
  start: number;
  cells: Cell[];
}

/** Righe della pagina `page` (da 0): solo quelle visibili. */
export function pageRows(data: Uint8Array, page: number, upper = true): Row[] {
  const rows: Row[] = [];
  const first = Math.max(0, page) * PAGE_BYTES;
  const end = Math.min(data.length, first + PAGE_BYTES);
  for (let start = first; start < end; start += BYTES_PER_ROW) {
    const cells: Cell[] = [];
    for (let i = start; i < Math.min(start + BYTES_PER_ROW, end); i++) {
      cells.push({ index: i, hex: formatByte(data[i], upper), ch: asciiChar(data[i]) });
    }
    rows.push({ offset: formatOffset(start, upper), start, cells });
  }
  return rows;
}

// ---------- Ricerca ----------

export type PatternError = 'empty' | 'hex-char' | 'hex-odd';
export type PatternResult = { ok: true; bytes: Uint8Array } | { ok: false; error: PatternError; pos?: number; char?: string };

/** Sequenza di byte da cercare: esadecimale (spazi e 0x ammessi) o testo UTF-8. */
export function parsePattern(text: string, kind: 'hex' | 'text'): PatternResult {
  if (text === '') return { ok: false, error: 'empty' };
  if (kind === 'text') return { ok: true, bytes: new TextEncoder().encode(text) };
  const digits: string[] = [];
  let pos = 0;
  let prev = '';
  for (const ch of text) {
    pos++;
    if (/[\s:,-]/u.test(ch)) { prev = ''; continue; }
    if ((ch === 'x' || ch === 'X') && prev === '0' && digits.length % 2 === 1) {
      digits.pop();
      prev = '';
      continue;
    }
    if (!/[0-9a-fA-F]/.test(ch)) return { ok: false, error: 'hex-char', pos, char: ch };
    digits.push(ch);
    prev = ch;
  }
  if (digits.length === 0) return { ok: false, error: 'empty' };
  if (digits.length % 2) return { ok: false, error: 'hex-odd' };
  const out = new Uint8Array(digits.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(digits[2 * i] + digits[2 * i + 1], 16);
  return { ok: true, bytes: out };
}

/** «Ignora maiuscole» vale solo per la ricerca di testo: una sequenza esadecimale va trovata byte per byte. */
export const foldsCase = (kind: 'hex' | 'text', ignoreCase: boolean): boolean => kind === 'text' && ignoreCase;

const fold = (b: number, ignoreCase: boolean): number => (ignoreCase && b >= 0x41 && b <= 0x5a ? b + 32 : b);

function matchesAt(data: Uint8Array, pat: Uint8Array, at: number, ignoreCase: boolean): boolean {
  for (let k = 0; k < pat.length; k++) if (fold(data[at + k], ignoreCase) !== fold(pat[k], ignoreCase)) return false;
  return true;
}

/** Prima occorrenza a partire da `from` (compreso), senza giro; -1 se non c'è. */
export function findForward(data: Uint8Array, pat: Uint8Array, from: number, ignoreCase = false): number {
  if (pat.length === 0) return -1;
  const last = data.length - pat.length;
  for (let i = Math.max(0, from); i <= last; i++) if (matchesAt(data, pat, i, ignoreCase)) return i;
  return -1;
}

/** Ultima occorrenza che inizia a `from` o prima, senza giro; -1 se non c'è. */
export function findBackward(data: Uint8Array, pat: Uint8Array, from: number, ignoreCase = false): number {
  if (pat.length === 0) return -1;
  for (let i = Math.min(from, data.length - pat.length); i >= 0; i--) if (matchesAt(data, pat, i, ignoreCase)) return i;
  return -1;
}

export interface Found {
  index: number;
  /** True se la ricerca è ripartita dall'altro capo del file. */
  wrapped: boolean;
}

/** Occorrenza successiva (o precedente) alla posizione data, con giro completo. */
export function findNext(data: Uint8Array, pat: Uint8Array, from: number, backwards: boolean, ignoreCase = false): Found | null {
  if (pat.length === 0 || pat.length > data.length) return null;
  if (!backwards) {
    const a = findForward(data, pat, from + 1, ignoreCase);
    if (a >= 0) return { index: a, wrapped: false };
    const b = findForward(data, pat, 0, ignoreCase);
    return b >= 0 ? { index: b, wrapped: true } : null;
  }
  const a = findBackward(data, pat, from - 1, ignoreCase);
  if (a >= 0) return { index: a, wrapped: false };
  const b = findBackward(data, pat, data.length - pat.length, ignoreCase);
  return b >= 0 ? { index: b, wrapped: true } : null;
}

/**
 * Posizione da passare a `findNext`. La selezione corrente viene saltata solo se è già un'occorrenza:
 * altrimenti anche il byte selezionato può essere l'inizio di un risultato (subito dopo l'apertura, l'offset 0).
 */
export function searchFrom(data: Uint8Array, pat: Uint8Array, selFrom: number, selLength: number, backwards: boolean, ignoreCase = false): number {
  if (selFrom < 0) return backwards ? data.length : -1;
  const onMatch = selLength === pat.length && selFrom + pat.length <= data.length && matchesAt(data, pat, selFrom, ignoreCase);
  if (onMatch) return selFrom;
  return backwards ? selFrom + 1 : selFrom - 1;
}

/** Numero di occorrenze (anche sovrapposte) fino a un massimo; `capped` è true se ce ne sono altre. */
export function countMatches(data: Uint8Array, pat: Uint8Array, ignoreCase = false, limit = 10000): { count: number; capped: boolean } {
  let count = 0;
  let at = findForward(data, pat, 0, ignoreCase);
  while (at >= 0) {
    if (++count >= limit) return { count, capped: findForward(data, pat, at + 1, ignoreCase) >= 0 };
    at = findForward(data, pat, at + 1, ignoreCase);
  }
  return { count, capped: false };
}

// ---------- Vai a offset ----------

/** Offset decimale oppure esadecimale con 0x o $ davanti (o h in coda). Null se non valido o fuori dal file. */
export function parseOffset(text: string, length: number): number | null {
  const t = text.trim().replace(/[\s_]/g, '');
  let n: number;
  if (/^(0x|\$)[0-9a-f]+$/i.test(t)) n = parseInt(t.replace(/^(0x|\$)/i, ''), 16);
  else if (/^[0-9a-f]+h$/i.test(t)) n = parseInt(t.slice(0, -1), 16);
  else if (/^\d+$/.test(t)) n = parseInt(t, 10);
  else return null;
  return Number.isSafeInteger(n) && n >= 0 && n < length ? n : null;
}

// ---------- Magic number ----------

export interface Signature {
  /** Nome leggibile (in italiano). */
  name: string;
  /** Nome inglese, solo se diverso. */
  en?: string;
  /** Estensione tipica, senza punto. */
  ext: string;
  /** Byte da trovare. */
  magic: readonly number[];
  /** Posizione dei byte nel file (0 se non indicata). */
  offset?: number;
  /** Controllo aggiuntivo, per distinguere formati con la stessa intestazione (RIFF, ftyp). */
  test?: (d: Uint8Array) => boolean;
}

const ascii = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));
const at = (d: Uint8Array, offset: number, s: string): boolean => s.length + offset <= d.length && ascii(s).every((c, i) => d[offset + i] === c);
const brand = (...names: string[]) => (d: Uint8Array) => names.some((n) => at(d, 8, n));
/** Come `brand`, ma guarda anche le marche compatibili del box `ftyp` (gli AVIF possono avere `mif1` come principale). */
const anyBrand = (...names: string[]) => (d: Uint8Array) => {
  if (brand(...names)(d)) return true;
  const size = Math.min(d.length, d.length >= 4 ? d[0] * 0x1000000 + (d[1] << 16) + (d[2] << 8) + d[3] : 0, 256);
  for (let o = 16; o + 4 <= size; o += 4) if (names.some((n) => at(d, o, n))) return true;
  return false;
};

/** Elenco ordinato: i formati più specifici vengono prima di quelli generici con la stessa intestazione. */
export const SIGNATURES: readonly Signature[] = [
  { name: 'PNG', ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { name: 'JPEG', ext: 'jpg', magic: [0xff, 0xd8, 0xff] },
  { name: 'GIF (87a)', ext: 'gif', magic: ascii('GIF87a') },
  { name: 'GIF (89a)', ext: 'gif', magic: ascii('GIF89a') },
  { name: 'WebP', ext: 'webp', magic: ascii('RIFF'), test: (d) => at(d, 8, 'WEBP') },
  { name: 'WAV', ext: 'wav', magic: ascii('RIFF'), test: (d) => at(d, 8, 'WAVE') },
  { name: 'AVI', ext: 'avi', magic: ascii('RIFF'), test: (d) => at(d, 8, 'AVI ') },
  { name: 'AIFF', ext: 'aiff', magic: ascii('FORM'), test: (d) => at(d, 8, 'AIFF') || at(d, 8, 'AIFC') },
  { name: 'AVIF', ext: 'avif', magic: ascii('ftyp'), offset: 4, test: anyBrand('avif', 'avis') },
  { name: 'HEIC / HEIF', ext: 'heic', magic: ascii('ftyp'), offset: 4, test: brand('heic', 'heix', 'mif1', 'msf1', 'hevc') },
  { name: 'QuickTime (MOV)', ext: 'mov', magic: ascii('ftyp'), offset: 4, test: brand('qt  ') },
  { name: 'M4A (audio MP4)', en: 'M4A (MP4 audio)', ext: 'm4a', magic: ascii('ftyp'), offset: 4, test: brand('M4A ', 'M4B ') },
  { name: 'MP4 / ISO base media', ext: 'mp4', magic: ascii('ftyp'), offset: 4 },
  { name: 'Matroska / WebM', ext: 'mkv', magic: [0x1a, 0x45, 0xdf, 0xa3] },
  { name: 'PDF', ext: 'pdf', magic: ascii('%PDF-') },
  { name: 'PostScript', ext: 'ps', magic: ascii('%!PS') },
  { name: 'ZIP (anche docx, xlsx, jar, apk, epub)', en: 'ZIP (also docx, xlsx, jar, apk, epub)', ext: 'zip', magic: [0x50, 0x4b, 0x03, 0x04] },
  { name: 'ZIP (vuoto)', en: 'ZIP (empty)', ext: 'zip', magic: [0x50, 0x4b, 0x05, 0x06] },
  { name: 'GZIP', ext: 'gz', magic: [0x1f, 0x8b, 0x08] },
  { name: 'BZIP2', ext: 'bz2', magic: ascii('BZh') },
  { name: 'XZ', ext: 'xz', magic: [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00] },
  { name: '7-Zip', ext: '7z', magic: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c] },
  { name: 'RAR 5', ext: 'rar', magic: [...ascii('Rar!'), 0x1a, 0x07, 0x01, 0x00] },
  { name: 'RAR 4', ext: 'rar', magic: [...ascii('Rar!'), 0x1a, 0x07, 0x00] },
  { name: 'Zstandard', ext: 'zst', magic: [0x28, 0xb5, 0x2f, 0xfd] },
  { name: 'LZ4', ext: 'lz4', magic: [0x04, 0x22, 0x4d, 0x18] },
  { name: 'TAR', ext: 'tar', magic: ascii('ustar'), offset: 257 },
  { name: 'ELF', ext: 'elf', magic: [0x7f, 0x45, 0x4c, 0x46] },
  { name: 'WebAssembly', ext: 'wasm', magic: [0x00, 0x61, 0x73, 0x6d] },
  { name: 'Java class', ext: 'class', magic: [0xca, 0xfe, 0xba, 0xbe], test: (d) => d.length >= 8 && ((d[6] << 8) | d[7]) >= 44 },
  { name: 'Mach-O universale', en: 'Mach-O universal', ext: '', magic: [0xca, 0xfe, 0xba, 0xbe], test: (d) => d.length < 8 || ((d[6] << 8) | d[7]) < 44 },
  { name: 'Mach-O 32 bit', ext: '', magic: [0xce, 0xfa, 0xed, 0xfe] },
  { name: 'Mach-O 64 bit', ext: '', magic: [0xcf, 0xfa, 0xed, 0xfe] },
  { name: 'Dalvik (DEX)', ext: 'dex', magic: [...ascii('dex\n'), 0x30, 0x33] },
  { name: 'PE / eseguibile Windows (MZ)', en: 'PE / Windows executable (MZ)', ext: 'exe', magic: ascii('MZ') },
  { name: 'Collegamento Windows (LNK)', en: 'Windows shortcut (LNK)', ext: 'lnk', magic: [0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00] },
  { name: 'OLE2 (doc, xls, ppt, msi)', ext: 'doc', magic: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] },
  { name: 'SQLite', ext: 'sqlite', magic: [...ascii('SQLite format 3'), 0x00] },
  { name: 'MP3 (con tag ID3)', en: 'MP3 (with ID3 tag)', ext: 'mp3', magic: ascii('ID3') },
  { name: 'MP3 (frame MPEG)', en: 'MP3 (MPEG frame)', ext: 'mp3', magic: [0xff], test: (d) => d.length > 1 && (d[1] & 0xe6) === 0xe2 && (d[1] & 0x18) !== 0x08 },
  { name: 'FLAC', ext: 'flac', magic: ascii('fLaC') },
  { name: 'Ogg', ext: 'ogg', magic: ascii('OggS') },
  { name: 'MIDI', ext: 'mid', magic: ascii('MThd') },
  { name: 'BMP', ext: 'bmp', magic: ascii('BM'), test: (d) => d.length >= 14 && d[6] === 0 && d[7] === 0 && d[8] === 0 && d[9] === 0 },
  { name: 'TIFF (little endian)', ext: 'tif', magic: [0x49, 0x49, 0x2a, 0x00] },
  { name: 'TIFF (big endian)', ext: 'tif', magic: [0x4d, 0x4d, 0x00, 0x2a] },
  { name: 'ICO', ext: 'ico', magic: [0x00, 0x00, 0x01, 0x00] },
  { name: 'Photoshop (PSD)', ext: 'psd', magic: ascii('8BPS') },
  { name: 'WOFF', ext: 'woff', magic: ascii('wOFF') },
  { name: 'WOFF2', ext: 'woff2', magic: ascii('wOF2') },
  { name: 'OpenType (OTF)', ext: 'otf', magic: ascii('OTTO') },
  { name: 'TrueType (TTF)', ext: 'ttf', magic: [0x00, 0x01, 0x00, 0x00, 0x00] },
  { name: 'Flash (SWF)', ext: 'swf', magic: ascii('FWS') },
  { name: 'Flash compresso (SWF)', en: 'Compressed Flash (SWF)', ext: 'swf', magic: ascii('CWS') },
  { name: 'PCAP (little endian)', ext: 'pcap', magic: [0xd4, 0xc3, 0xb2, 0xa1] },
  { name: 'PCAP (big endian)', ext: 'pcap', magic: [0xa1, 0xb2, 0xc3, 0xd4] },
  { name: 'ISO 9660', ext: 'iso', magic: ascii('CD001'), offset: 0x8001 },
  { name: 'RTF', ext: 'rtf', magic: ascii('{\\rtf') },
  { name: 'Script con shebang', en: 'Script with shebang', ext: 'sh', magic: ascii('#!') },
  { name: 'XML', ext: 'xml', magic: ascii('<?xml') },
  { name: 'PEM', ext: 'pem', magic: ascii('-----BEGIN ') },
  { name: 'Testo UTF-8 con BOM', en: 'UTF-8 text with BOM', ext: 'txt', magic: [0xef, 0xbb, 0xbf] },
  { name: 'Testo UTF-16 LE con BOM', en: 'UTF-16 LE text with BOM', ext: 'txt', magic: [0xff, 0xfe] },
  { name: 'Testo UTF-16 BE con BOM', en: 'UTF-16 BE text with BOM', ext: 'txt', magic: [0xfe, 0xff] },
];

function signatureMatches(d: Uint8Array, s: Signature): boolean {
  const off = s.offset ?? 0;
  if (off + s.magic.length > d.length) return false;
  for (let i = 0; i < s.magic.length; i++) if (d[off + i] !== s.magic[i]) return false;
  return s.test ? s.test(d) : true;
}

/** Formati compatibili con i primi byte del file, dal più specifico al più generico. */
export function detectTypes(data: Uint8Array): Signature[] {
  return SIGNATURES.filter((s) => signatureMatches(data, s));
}

/** Il formato più probabile, o null. */
export function detectType(data: Uint8Array): Signature | null {
  return detectTypes(data)[0] ?? null;
}

export const typeName = (s: Signature, lang: 'it' | 'en'): string => (lang === 'en' ? (s.en ?? s.name) : s.name);

/** Separatore decimale della lingua per i numeri in virgola mobile (gli interi non ne hanno). */
export const localFloat = (value: string, lang: 'it' | 'en'): string => (lang === 'it' ? value.replace('.', ',') : value);

// ---------- Interpretazione dei byte selezionati ----------

export interface Interpretation {
  id: string;
  /** Valore, o null se i byte selezionati non bastano. */
  value: string | null;
}

const fmtFloat = (n: number): string => (Number.isNaN(n) ? 'NaN' : Number.isFinite(n) ? String(n) : n > 0 ? 'Infinity' : '-Infinity');

/**
 * Interpreta i byte a partire da `start` (il numero richiesto dal tipo, indipendentemente da quanti ne siano selezionati).
 * Le stringhe usano i byte selezionati (massimo 256).
 */
export function interpret(data: Uint8Array, start: number, selLength: number): Interpretation[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const left = data.length - start;
  const out: Interpretation[] = [];
  const num = (id: string, size: number, read: () => string) => out.push({ id, value: left >= size ? read() : null });
  num('u8', 1, () => String(view.getUint8(start)));
  num('i8', 1, () => String(view.getInt8(start)));
  num('u16le', 2, () => String(view.getUint16(start, true)));
  num('u16be', 2, () => String(view.getUint16(start, false)));
  num('i16le', 2, () => String(view.getInt16(start, true)));
  num('i16be', 2, () => String(view.getInt16(start, false)));
  num('u32le', 4, () => String(view.getUint32(start, true)));
  num('u32be', 4, () => String(view.getUint32(start, false)));
  num('i32le', 4, () => String(view.getInt32(start, true)));
  num('i32be', 4, () => String(view.getInt32(start, false)));
  num('u64le', 8, () => view.getBigUint64(start, true).toString());
  num('u64be', 8, () => view.getBigUint64(start, false).toString());
  num('f32le', 4, () => fmtFloat(view.getFloat32(start, true)));
  num('f32be', 4, () => fmtFloat(view.getFloat32(start, false)));
  num('f64le', 8, () => fmtFloat(view.getFloat64(start, true)));
  num('f64be', 8, () => fmtFloat(view.getFloat64(start, false)));
  num('bin', 1, () => data[start].toString(2).padStart(8, '0'));
  const n = Math.max(1, Math.min(selLength, 256, left));
  const slice = data.subarray(start, start + n);
  out.push({ id: 'utf8', value: left > 0 ? new TextDecoder('utf-8').decode(slice).replace(/[\u0000-\u001f\u007f]/g, '·') : null });
  out.push({ id: 'ascii', value: left > 0 ? Array.from(slice, (b) => (b < 0x80 ? asciiChar(b) : '.')).join('') : null });
  return out;
}

/** Massimo di byte copiati in una volta. */
export const MAX_COPY_BYTES = 4096;

/** Byte dell'intervallo [from, to] (estremi compresi, in qualsiasi ordine) come testo esadecimale separato da spazi. */
export function rangeHex(data: Uint8Array, a: number, b: number, upper = true, max = MAX_COPY_BYTES): string {
  const from = Math.max(0, Math.min(a, b));
  const to = Math.min(data.length - 1, Math.max(a, b), from + max - 1);
  const parts: string[] = [];
  for (let i = from; i <= to; i++) parts.push(formatByte(data[i], upper));
  return parts.join(' ');
}
