// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isExifSegment, isXmpSegment, jpegSegments, parseTiff, type JpegSegment } from '../exif-viewer/exif-parser';

/**
 * Data di scatto dei JPEG senza ricompressione. Se la data esiste già si riscrivono solo i suoi byte; se manca,
 * la cartella (IFD) che la deve contenere viene ricopiata in coda al blocco EXIF e il puntatore aggiornato:
 * i dati già presenti non si spostano mai, quindi restano validi anche gli indirizzi interni (MakerNote, miniatura).
 */

export interface DateParts {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}

export type DateErrorCode = 'not-jpeg' | 'bad-jpeg' | 'bad-exif' | 'too-big';

export class DateError extends Error {
  constructor(readonly code: DateErrorCode) {
    super(code);
  }
}

export const MIN_YEAR = 1800;
export const MAX_YEAR = 2999;

// ---- date ---------------------------------------------------------------------------------------

const toUtc = (p: DateParts) => Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);

function fromUtc(ms: number): DateParts {
  const d = new Date(ms);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
}

/** La data se esiste davvero nel calendario e nell'intervallo ammesso, altrimenti null. */
export function validDate(p: DateParts): DateParts | null {
  if (p.y < MIN_YEAR || p.y > MAX_YEAR || p.h > 23 || p.mi > 59 || p.s > 59) return null;
  const back = fromUtc(toUtc(p));
  return back.y === p.y && back.mo === p.mo && back.d === p.d ? p : null;
}

const parts = (m: RegExpExecArray): DateParts | null =>
  validDate({ y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: +(m[6] ?? 0) });

/** Data nel formato EXIF «AAAA:MM:GG HH:MM:SS». */
export function parseExifDate(text: string): DateParts | null {
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(text);
  return m ? parts(m) : null;
}

/** Valore di un campo `datetime-local` (i secondi possono mancare). */
export function parseInputDate(text: string): DateParts | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?$/.exec(text);
  return m ? parts(m) : null;
}

/** Valore di un campo `time`. */
export function parseTime(text: string): Pick<DateParts, 'h' | 'mi' | 's'> | null {
  const m = /^(\d\d):(\d\d)(?::(\d\d))?$/.exec(text);
  if (!m) return null;
  const t = { h: +m[1], mi: +m[2], s: +(m[3] ?? 0) };
  return t.h <= 23 && t.mi <= 59 && t.s <= 59 ? t : null;
}

const p2 = (n: number) => String(n).padStart(2, '0');
export const formatExifDate = (p: DateParts) => `${String(p.y).padStart(4, '0')}:${p2(p.mo)}:${p2(p.d)} ${p2(p.h)}:${p2(p.mi)}:${p2(p.s)}`;
/** Data leggibile e non ambigua per l'elenco: «2024-03-15 10:22:01»; il testo originale se non è una data valida. */
export const showDate = (exif: string) => exif.replace(/^(\d{4}):(\d\d):(\d\d)/, '$1-$2-$3');

export function shiftDate(p: DateParts, seconds: number): DateParts | null {
  return validDate(fromUtc(toUtc(p) + seconds * 1000));
}

export interface NameDate {
  date: DateParts;
  /** false se nel nome c'è solo il giorno e l'ora è quella predefinita. */
  hasTime: boolean;
}

/** Data nel nome del file: IMG_20240315_102201, PXL_20240315_102201123, «2024-03-15 at 10.22.01», IMG-20240315-WA0001. */
export function dateFromName(name: string, fallback: Pick<DateParts, 'h' | 'mi' | 's'>): NameDate | null {
  const day = /(?<!\d)((?:18|19|2\d)\d\d)([-_.]?)(\d\d)\2(\d\d)(?!\d)/g;
  for (let m = day.exec(name); m; m = day.exec(name)) {
    const base = { y: +m[1], mo: +m[3], d: +m[4] };
    const rest = name.slice(m.index + m[0].length);
    const t = /^(?:[ _T-]| at | alle )(\d\d)([-_.h:]?)(\d\d)\2(\d\d)(?:\d{3})?(?!\d)/.exec(rest);
    const timed = t && validDate({ ...base, h: +t[1], mi: +t[3], s: +t[4] });
    if (timed) return { date: timed, hasTime: true };
    const plain = validDate({ ...base, ...fallback });
    if (plain) return { date: plain, hasTime: false };
    day.lastIndex = m.index + 1;
  }
  return null;
}

/** Fusi orari proponibili (ore e minuti rispetto a UTC). */
export const OFFSETS: readonly string[] = [
  '-12:00', '-11:00', '-10:00', '-09:30', '-09:00', '-08:00', '-07:00', '-06:00', '-05:00', '-04:00', '-03:30', '-03:00', '-02:00', '-01:00',
  '+00:00', '+01:00', '+02:00', '+03:00', '+03:30', '+04:00', '+04:30', '+05:00', '+05:30', '+05:45', '+06:00', '+06:30', '+07:00', '+08:00',
  '+08:45', '+09:00', '+09:30', '+10:00', '+10:30', '+11:00', '+12:00', '+12:45', '+13:00', '+13:45', '+14:00',
];

// ---- lettura --------------------------------------------------------------------------------------

export interface PhotoDates {
  hasExif: boolean;
  /** DateTimeOriginal, DateTimeDigitized e DateTime come sono scritte («» se assenti). */
  original: string;
  digitized: string;
  modified: string;
  offset: string;
  /** Il file ha date anche in XMP o IPTC, che non vengono toccate. */
  otherDates: boolean;
}

interface Jpeg {
  segments: JpegSegment[];
  exif: JpegSegment | undefined;
}

function openJpeg(b: Uint8Array): Jpeg {
  if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) throw new DateError('not-jpeg');
  const { segments, scanStart } = jpegSegments(b);
  if (b[scanStart] !== 0xff || b[scanStart + 1] !== 0xda) throw new DateError('bad-jpeg');
  return { segments, exif: segments.find((s) => isExifSegment(b, s)) };
}

const latin = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

function hasOtherDates(b: Uint8Array, segments: JpegSegment[]): boolean {
  return segments.some((s) => {
    if (isXmpSegment(b, s)) return /CreateDate|DateCreated|DateTimeOriginal|ModifyDate/.test(latin(b.subarray(s.start, s.end)));
    // IPTC 2:55 (DateCreated)
    return s.marker === 0xed && latin(b.subarray(s.start, s.end)).includes('\x1c\x02\x37');
  });
}

export function readDates(b: Uint8Array): PhotoDates {
  const { segments, exif } = openJpeg(b);
  const out: PhotoDates = { hasExif: !!exif, original: '', digitized: '', modified: '', offset: '', otherDates: hasOtherDates(b, segments) };
  if (!exif) return out;
  const tiff = b.subarray(exif.start + 10, exif.end);
  readTiff(tiff);
  for (const t of parseTiff(tiff).tags) {
    if (typeof t.value !== 'string') continue;
    if (t.ifd === 'ifd0' && t.tag === 0x0132) out.modified = t.value;
    else if (t.ifd === 'exif' && t.tag === 0x9003) out.original = t.value;
    else if (t.ifd === 'exif' && t.tag === 0x9004) out.digitized = t.value;
    else if (t.ifd === 'exif' && (t.tag === 0x9011 || (t.tag === 0x9010 && !out.offset))) out.offset = t.value;
  }
  return out;
}

// ---- cosa scrivere ---------------------------------------------------------------------------------

export type Plan =
  | { mode: 'set'; date: DateParts }
  | { mode: 'shift'; seconds: number }
  | { mode: 'name'; time: Pick<DateParts, 'h' | 'mi' | 's'> };

export interface Change {
  original?: string;
  digitized?: string;
  modified?: string;
  offset?: string;
}

export type SkipReason = 'no-date' | 'no-name-date' | 'range';
export type Outcome = { change: Change; date: DateParts } | { skip: SkipReason };

/** Le nuove date di una foto. Nello spostamento cambiano solo le date già presenti e valide. */
export function planChange(info: PhotoDates, name: string, plan: Plan, offset: string | null): Outcome {
  const extra = offset ? { offset } : {};
  if (plan.mode !== 'shift') {
    const date = plan.mode === 'set' ? plan.date : dateFromName(name, plan.time)?.date;
    if (!date) return { skip: 'no-name-date' };
    const text = formatExifDate(date);
    return { change: { original: text, digitized: text, modified: text, ...extra }, date };
  }
  const change: Change = { ...extra };
  let main: DateParts | null = null;
  for (const key of ['original', 'digitized', 'modified'] as const) {
    const old = parseExifDate(info[key]);
    if (!old) continue;
    const next = shiftDate(old, plan.seconds);
    if (!next) return { skip: 'range' };
    change[key] = formatExifDate(next);
    main ??= next;
  }
  return main ? { change, date: main } : { skip: 'no-date' };
}

// ---- scrittura ------------------------------------------------------------------------------------

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const EXIF_POINTER = 0x8769;

interface Entry {
  tag: number;
  type: number;
  count: number;
  /** Posizione della voce di 12 byte nel blocco TIFF. */
  pos: number;
}

interface Ifd {
  entries: Entry[];
  next: number;
}

interface Tiff {
  little: boolean;
  ifd0: Ifd;
  exif: Ifd | null;
}

const view = (t: Uint8Array) => new DataView(t.buffer, t.byteOffset, t.byteLength);

function readIfd(t: Uint8Array, offset: number, little: boolean): Ifd {
  const dv = view(t);
  if (offset < 8 || offset + 2 > t.length) throw new DateError('bad-exif');
  const n = dv.getUint16(offset, little);
  const end = offset + 2 + n * 12;
  if (end > t.length) throw new DateError('bad-exif');
  const entries: Entry[] = [];
  for (let i = 0; i < n; i++) {
    const pos = offset + 2 + i * 12;
    entries.push({ tag: dv.getUint16(pos, little), type: dv.getUint16(pos + 2, little), count: dv.getUint32(pos + 4, little), pos });
  }
  return { entries, next: end + 4 <= t.length ? dv.getUint32(end, little) : 0 };
}

/** Controlla la struttura prima di scrivere: un blocco danneggiato non si tocca. */
function readTiff(t: Uint8Array): Tiff {
  if (t.length < 8) throw new DateError('bad-exif');
  const little = t[0] === 0x49 && t[1] === 0x49;
  if (!little && !(t[0] === 0x4d && t[1] === 0x4d)) throw new DateError('bad-exif');
  const dv = view(t);
  if (dv.getUint16(2, little) !== 42) throw new DateError('bad-exif');
  const ifd0 = readIfd(t, dv.getUint32(4, little), little);
  const pointer = ifd0.entries.find((e) => e.tag === EXIF_POINTER);
  return { little, ifd0, exif: pointer ? readIfd(t, dv.getUint32(pointer.pos + 8, little), little) : null };
}

interface NewEntry {
  tag: number;
  type: number;
  data: Uint8Array;
}

const asciiz = (s: string) => Uint8Array.from(`${s}\0`, (c) => c.charCodeAt(0));

/** Riscrive sul posto i valori che ci stanno; restituisce quelli da aggiungere. */
function overwrite(t: Uint8Array, ifd: Ifd | null, wanted: [number, string][], little: boolean): NewEntry[] {
  const dv = view(t);
  const missing: NewEntry[] = [];
  for (const [tag, value] of wanted) {
    const data = asciiz(value);
    const e = ifd?.entries.find((x) => x.tag === tag);
    if (e && e.type === 2 && e.count >= data.length && e.count > 4) {
      const at = dv.getUint32(e.pos + 8, little);
      if (at >= 8 && at + e.count <= t.length) {
        t.fill(0, at, at + e.count);
        t.set(data, at);
        continue;
      }
    }
    missing.push({ tag, type: 2, data });
  }
  return missing;
}

/** Ricopia la cartella in coda al blocco, con le voci nuove al posto di quelle con la stessa tag. */
function appendIfd(t: Uint8Array, ifd: Ifd | null, add: NewEntry[], little: boolean): { tiff: Uint8Array; offset: number } {
  const replaced = new Set(add.map((a) => a.tag));
  const kept = (ifd?.entries ?? []).filter((e) => !replaced.has(e.tag));
  const count = kept.length + add.length;
  const even = (n: number) => n + (n & 1);
  const dataStart = even(t.length);
  const offset = dataStart + add.reduce((s, a) => s + (a.data.length > 4 ? even(a.data.length) : 0), 0);
  const out = new Uint8Array(offset + 2 + count * 12 + 4);
  out.set(t);
  const dv = view(out);
  let at = dataStart;
  const raw: { tag: number; bytes: Uint8Array }[] = kept.map((e) => ({ tag: e.tag, bytes: t.subarray(e.pos, e.pos + 12) }));
  for (const a of add) {
    const bytes = new Uint8Array(12);
    const ev = view(bytes);
    ev.setUint16(0, a.tag, little);
    ev.setUint16(2, a.type, little);
    ev.setUint32(4, a.data.length / TYPE_SIZE[a.type], little);
    if (a.data.length <= 4) bytes.set(a.data, 8);
    else {
      out.set(a.data, at);
      ev.setUint32(8, at, little);
      at += even(a.data.length);
    }
    raw.push({ tag: a.tag, bytes });
  }
  raw.sort((a, b) => a.tag - b.tag);
  dv.setUint16(offset, count, little);
  raw.forEach((r, i) => out.set(r.bytes, offset + 2 + i * 12));
  dv.setUint32(offset + 2 + count * 12, ifd?.next ?? 0, little);
  return { tiff: out, offset };
}

const wantedPairs = (list: [number, string | undefined][]) => list.filter((x): x is [number, string] => x[1] !== undefined);

/** Blocco TIFF con le date richieste. `source` null: se ne crea uno nuovo. */
function patchTiff(source: Uint8Array | null, c: Change): Uint8Array {
  let t: Uint8Array = source ? source.slice() : Uint8Array.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0]);
  const { little, ifd0, exif } = readTiff(t);
  const add0 = overwrite(t, ifd0, wantedPairs([[0x0132, c.modified]]), little);
  const inExif = wantedPairs([
    [0x9003, c.original],
    [0x9004, c.digitized],
    // il fuso segue le date a cui si riferisce
    [0x9010, c.offset],
    [0x9011, c.offset],
    [0x9012, c.offset],
  ]);
  const addExif = overwrite(t, exif, inExif, little);
  if (addExif.length > 0) {
    if (!exif) addExif.push({ tag: 0x9000, type: 7, data: Uint8Array.from([0x30, 0x32, 0x33, 0x32]) });
    const r = appendIfd(t, exif, addExif, little);
    t = r.tiff;
    const pointer = ifd0.entries.find((e) => e.tag === EXIF_POINTER);
    if (pointer) view(t).setUint32(pointer.pos + 8, r.offset, little);
    else {
      const data = new Uint8Array(4);
      view(data).setUint32(0, r.offset, little);
      add0.push({ tag: EXIF_POINTER, type: 4, data });
    }
  }
  if (add0.length > 0) {
    const r = appendIfd(t, ifd0, add0, little);
    t = r.tiff;
    view(t).setUint32(4, r.offset, little);
  }
  return t;
}

/**
 * Se il blocco EXIF cambia lunghezza, l'indice delle immagini multiple (APP2 «MPF») va aggiornato: la prima
 * immagine diventa più lunga e, se l'indice sta prima dell'EXIF, si spostano anche le successive.
 */
function fixMpf(out: Uint8Array, delta: number, exifAt: number): void {
  const { segments } = jpegSegments(out);
  const mpf = segments.find((s) => s.marker === 0xe2 && latin(out.subarray(s.start + 4, s.start + 8)) === 'MPF\0');
  if (!mpf) return;
  const t = out.subarray(mpf.start + 8, mpf.end);
  const little = t[0] === 0x49;
  let ifd: Ifd;
  try {
    ifd = readIfd(t, view(t).getUint32(4, little), little);
  } catch {
    return;
  }
  const list = ifd.entries.find((e) => e.tag === 0xb002);
  if (!list) return;
  const dv = view(t);
  const at = dv.getUint32(list.pos + 8, little);
  if (at + list.count > t.length) return;
  for (let p = at; p + 16 <= at + list.count; p += 16) {
    const offset = dv.getUint32(p + 8, little);
    if (offset === 0) dv.setUint32(p + 4, dv.getUint32(p + 4, little) + delta, little);
    else if (mpf.start < exifAt) dv.setUint32(p + 8, offset + delta, little);
  }
}

/** Il JPEG con le nuove date: cambia solo il blocco EXIF, tutto il resto è copiato byte per byte. */
export function writeDates(b: Uint8Array, change: Change): Uint8Array {
  const { segments, exif } = openJpeg(b);
  const tiff = patchTiff(exif ? b.subarray(exif.start + 10, exif.end) : null, change);
  const len = 8 + tiff.length;
  if (len > 0xffff) throw new DateError('too-big');
  // senza EXIF il blocco va subito dopo l'eventuale APP0 (JFIF)
  let from = exif?.start ?? 2;
  if (!exif) for (const s of segments) if (s.marker === 0xe0 && s.start === from) from = s.end;
  const to = exif?.end ?? from;
  const size = len + 2;
  const out = new Uint8Array(b.length - (to - from) + size);
  out.set(b.subarray(0, from));
  out.set([0xff, 0xe1, len >> 8, len & 255, 0x45, 0x78, 0x69, 0x66, 0, 0], from);
  out.set(tiff, from + 10);
  out.set(b.subarray(to), from + size);
  const delta = size - (to - from);
  if (delta !== 0) fixMpf(out, delta, from);
  return out;
}

/** Nomi unici per lo ZIP: «foto.jpg», «foto (2).jpg»… */
export function uniqueName(name: string, used: Set<string>): string {
  const dot = name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  let out = name;
  for (let n = 2; used.has(out.toLowerCase()); n++) out = `${stem} (${n})${ext}`;
  used.add(out.toLowerCase());
  return out;
}
