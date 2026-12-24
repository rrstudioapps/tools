// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura dei tag ID3 (v1, v1.1, v2.2, v2.3, v2.4). L'audio non viene mai toccato: si riscrivono solo i tag.
import { GENRES } from './genres';

export const MAX_FILE = 100 * 1024 * 1024;
export const MAX_TOTAL = 300 * 1024 * 1024;
export const MAX_FILES = 100;
export const MAX_COVER = 10 * 1024 * 1024;

export type Mp3ErrorCode = 'notMp3' | 'truncated' | 'badTag' | 'version' | 'compressedTag' | 'tooBig';
export class Mp3Error extends Error {
  constructor(readonly code: Mp3ErrorCode) {
    super(code);
  }
}

export const FIELDS = ['title', 'artist', 'album', 'year', 'track', 'genre', 'comment'] as const;
export type Field = (typeof FIELDS)[number];
export type Fields = Record<Field, string>;

export interface Picture {
  mime: string;
  data: Uint8Array;
}

export interface Frame {
  id: string;
  data: Uint8Array;
  /** Flag di stato nella disposizione v2.4 (0x40, 0x20, 0x10). */
  status: number;
  /** Flag di formato della versione d'origine (compressione, cifratura, gruppo): se non 0 il contenuto resta opaco. */
  format: number;
}

export interface Mp3 {
  /** Versione ID3v2 trovata, null se assente. */
  version: 2 | 3 | 4 | null;
  frames: Frame[];
  audio: Uint8Array;
  v1: Uint8Array | null;
  fields: Fields;
  cover: Picture | null;
  /** Elementi del tag che non si possono conservare (frame v2.2 senza equivalente, secondi tag). */
  lost: string[];
}

export type OutputVersion = 3 | 4;
export type V1Mode = 'keep' | 'add' | 'remove';

// ---------------------------------------------------------------------------------------------------------------
// Numeri e testo

const syncsafe = (b: Uint8Array, at: number): number => {
  if ((b[at] | b[at + 1] | b[at + 2] | b[at + 3]) & 0x80) throw new Mp3Error('badTag');
  return (b[at] << 21) | (b[at + 1] << 14) | (b[at + 2] << 7) | b[at + 3];
};
const uint32 = (b: Uint8Array, at: number): number => ((b[at] << 24) >>> 0) + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3];
const toSyncsafe = (n: number): number[] => [(n >>> 21) & 0x7f, (n >>> 14) & 0x7f, (n >>> 7) & 0x7f, n & 0x7f];
const toUint32 = (n: number): number[] => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const ascii = (b: Uint8Array, at: number, length: number): string => String.fromCharCode(...b.subarray(at, at + length));

export function concat(parts: readonly (Uint8Array | readonly number[])[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Desincronizzazione al contrario: ogni `FF 00` torna `FF`. */
export function deunsync(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  let n = 0;
  for (let i = 0; i < data.length; i++) {
    out[n++] = data[i];
    if (data[i] === 0xff && data[i + 1] === 0) i++;
  }
  return out.subarray(0, n);
}

const latin1 = (b: Uint8Array): string => {
  let s = '';
  for (const c of b) s += String.fromCharCode(c);
  return s;
};

export function decodeString(data: Uint8Array, encoding: number): string {
  if (encoding === 0) return latin1(data);
  if (encoding === 3) return new TextDecoder('utf-8').decode(data);
  if (encoding !== 1 && encoding !== 2) throw new Mp3Error('badTag');
  // in UTF-16 ogni valore di una lista può avere il proprio BOM
  let out = '';
  let little = false;
  for (let i = 0; i + 1 < data.length; i += 2) {
    const first = i === 0 || out.endsWith('\u0000');
    if (first && data[i] === 0xff && data[i + 1] === 0xfe) little = true;
    else if (first && data[i] === 0xfe && data[i + 1] === 0xff) little = false;
    else out += String.fromCharCode(little ? data[i] | (data[i + 1] << 8) : (data[i] << 8) | data[i + 1]);
  }
  return out;
}

/** v2.3 scrive UTF-16 con BOM (codifica 1), v2.4 UTF-8 (codifica 3). Il terminatore è a parte. */
export function encodeString(text: string, version: OutputVersion): Uint8Array {
  if (version === 4) return new TextEncoder().encode(text);
  const out = new Uint8Array(2 + text.length * 2);
  out.set([0xff, 0xfe]);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out[2 + i * 2] = c & 0xff;
    out[3 + i * 2] = c >> 8;
  }
  return out;
}
const encodingByte = (v: OutputVersion): number => (v === 3 ? 1 : 3);
const terminator = (v: OutputVersion): number[] => (v === 3 ? [0, 0] : [0]);

/** Divide al primo terminatore (doppio e allineato in UTF-16). */
function splitString(data: Uint8Array, encoding: number): [Uint8Array, Uint8Array] {
  const wide = encoding === 1 || encoding === 2;
  for (let i = 0; i < data.length; i += wide ? 2 : 1) {
    if (data[i] === 0 && (!wide || data[i + 1] === 0)) return [data.subarray(0, i), data.subarray(i + (wide ? 2 : 1))];
  }
  return [data, data.subarray(data.length)];
}

const textValues = (data: Uint8Array): string[] => decodeString(data.subarray(1), data[0]).replace(/\u0000+$/, '').split('\u0000');
const textValue = (f: Frame | undefined): string => (f ? textValues(f.data).join(' / ') : '');

interface Comment {
  lang: string;
  description: string;
  text: string;
}
function readComment(data: Uint8Array): Comment {
  const [desc, rest] = splitString(data.subarray(4), data[0]);
  return { lang: ascii(data, 1, 3), description: decodeString(desc, data[0]), text: decodeString(rest, data[0]).replace(/\u0000+$/, '') };
}

interface ApicData extends Picture {
  type: number;
  description: string;
}
export function readPicture(data: Uint8Array): ApicData {
  const [mime, rest] = splitString(data.subarray(1), 0);
  const [desc, picture] = splitString(rest.subarray(1), data[0]);
  return { mime: latin1(mime).toLowerCase(), type: rest[0] ?? 0, description: decodeString(desc, data[0]), data: picture };
}

function textFrame(id: string, value: string, v: OutputVersion): Frame {
  return { id, data: concat([[encodingByte(v)], encodeString(value, v)]), status: 0, format: 0 };
}
function commentFrame(lang: string, description: string, text: string, v: OutputVersion, id = 'COMM'): Frame {
  const l = /^[A-Za-z]{3}$/.test(lang) ? lang : 'XXX';
  const data = concat([[encodingByte(v), ...[...l].map((c) => c.charCodeAt(0))], encodeString(description, v), terminator(v), encodeString(text, v)]);
  return { id, data, status: 0, format: 0 };
}
function pictureFrame(mime: string, type: number, description: string, picture: Uint8Array, v: OutputVersion): Frame {
  const data = concat([
    [encodingByte(v), ...[...mime].map((c) => c.charCodeAt(0) & 0xff), 0, type],
    encodeString(description, v), terminator(v), picture,
  ]);
  return { id: 'APIC', data, status: 0, format: 0 };
}

export function genreName(value: string): string {
  // v2.3: «(17)» o «(17)Testo»; v2.4: solo il numero
  const m = /^\((\d{1,3})\)(.*)$/.exec(value);
  if (m) return m[2] || (GENRES[Number(m[1])] ?? value);
  return /^\d{1,3}$/.test(value) ? (GENRES[Number(value)] ?? value) : value;
}

// ---------------------------------------------------------------------------------------------------------------
// Lettura

/** Nomi dei frame v2.2 (3 lettere) nel loro equivalente. */
const V22: Record<string, string> = {
  TT1: 'TIT1', TT2: 'TIT2', TT3: 'TIT3', TP1: 'TPE1', TP2: 'TPE2', TP3: 'TPE3', TP4: 'TPE4', TAL: 'TALB', TYE: 'TYER', TDA: 'TDAT',
  TIM: 'TIME', TRK: 'TRCK', TPA: 'TPOS', TCO: 'TCON', TCM: 'TCOM', TEN: 'TENC', TSS: 'TSSE', TBP: 'TBPM', TCR: 'TCOP', TPB: 'TPUB',
  TXX: 'TXXX', TLE: 'TLEN', TKE: 'TKEY', TLA: 'TLAN', TOR: 'TORY', TMT: 'TMED', TFT: 'TFLT', TCP: 'TCMP', TXT: 'TEXT', TOA: 'TOPE',
  TOL: 'TOLY', TOT: 'TOAL', TRC: 'TSRC', COM: 'COMM', ULT: 'USLT', PIC: 'APIC', UFI: 'UFID', POP: 'POPM', CNT: 'PCNT', GEO: 'GEOB',
  WXX: 'WXXX', WAF: 'WOAF', WAR: 'WOAR', WAS: 'WOAS', WCM: 'WCOM', WCP: 'WCOP', WPB: 'WPUB', MCI: 'MCDI',
};

interface Tag {
  version: 2 | 3 | 4;
  frames: Frame[];
  lost: string[];
  /** Byte occupati, intestazione e piè compresi. */
  size: number;
}

/**
 * Alcuni programmi scrivono in v2.4 le dimensioni dei frame come interi normali invece che syncsafe: se la lettura
 * secondo lo standard non torna si riprova così. Se non torna in nessuno dei due modi il file si rifiuta: salvandolo
 * si perderebbero in silenzio i frame non letti.
 */
function readTag(bytes: Uint8Array, at: number): Tag {
  try {
    return readTagWith(bytes, at, false);
  } catch (e) {
    if (bytes[at + 3] !== 4 || !(e instanceof Mp3Error) || e.code !== 'badTag') throw e;
    return readTagWith(bytes, at, true);
  }
}

function readTagWith(bytes: Uint8Array, at: number, plainSizes: boolean): Tag {
  if (at + 10 > bytes.length) throw new Mp3Error('truncated');
  const version = bytes[at + 3];
  const flags = bytes[at + 5];
  if (version !== 2 && version !== 3 && version !== 4) throw new Mp3Error('version');
  const length = syncsafe(bytes, at + 6);
  const size = 10 + length + (version === 4 && flags & 0x10 ? 10 : 0);
  if (at + size > bytes.length) throw new Mp3Error('truncated');
  if (version === 2 && flags & 0x40) throw new Mp3Error('compressedTag');
  let body = bytes.subarray(at + 10, at + 10 + length);
  if (version < 4 && flags & 0x80) body = deunsync(body);
  let pos = 0;
  if (version > 2 && flags & 0x40) {
    if (body.length < 4) throw new Mp3Error('badTag');
    pos = version === 3 ? 4 + uint32(body, 0) : syncsafe(body, 0);
    if (pos > body.length || pos < 4) throw new Mp3Error('badTag');
  }
  const tag: Tag = { version, frames: [], lost: [], size };
  const idLength = version === 2 ? 3 : 4;
  const header = version === 2 ? 6 : 10;
  while (pos + header <= body.length && body[pos] !== 0) {
    const id = ascii(body, pos, idLength);
    if (!/^[A-Z0-9]+$/.test(id)) throw new Mp3Error('badTag');
    let n: number;
    if (version === 2) n = (body[pos + 3] << 16) | (body[pos + 4] << 8) | body[pos + 5];
    else if (version === 3) n = uint32(body, pos + 4);
    else n = plainSizes ? uint32(body, pos + 4) : syncsafe(body, pos + 4);
    if (n > body.length - pos - header) throw new Mp3Error('badTag');
    let data = body.subarray(pos + header, pos + header + n);
    let status = 0;
    let format = 0;
    if (version === 3) {
      status = (body[pos + 8] & 0xe0) >> 1;
      format = body[pos + 9] & 0xe0;
    } else if (version === 4) {
      status = body[pos + 8] & 0x70;
      format = body[pos + 9] & 0x4f;
      if (format & 0x02 || flags & 0x80) data = deunsync(data);
      format &= ~0x02;
      if (format === 0x01) {
        // indicatore di lunghezza senza compressione: si toglie
        data = data.subarray(4);
        format = 0;
      }
    }
    pos += header + n;
    if (data.length === 0) continue;
    if (version === 2) {
      const mapped = V22[id];
      if (!mapped) {
        tag.lost.push(id);
        continue;
      }
      if (id === 'PIC') {
        if (data.length < 6) throw new Mp3Error('badTag');
        const kind = ascii(data, 1, 3).toUpperCase();
        const mime = kind === 'PNG' ? 'image/png' : kind === 'JPG' ? 'image/jpeg' : 'image/';
        data = concat([[data[0]], [...mime].map((c) => c.charCodeAt(0)), [0], data.subarray(4)]);
      }
      tag.frames.push({ id: mapped, data, status, format });
    } else tag.frames.push({ id, data, status, format });
  }
  // dopo i frame può esserci solo riempimento a zero: altro vuol dire che una dimensione è stata letta male
  if (body.subarray(pos).some((b) => b !== 0)) throw new Mp3Error('badTag');
  return tag;
}

/** Cerca l'intestazione di un frame MPEG vicino all'inizio dell'audio. */
export function looksLikeMpeg(audio: Uint8Array): boolean {
  const end = Math.min(audio.length - 3, 65_536);
  for (let i = 0; i < end; i++) {
    if (
      audio[i] === 0xff && (audio[i + 1] & 0xe0) === 0xe0 && (audio[i + 1] & 0x18) !== 0x08 && (audio[i + 1] & 0x06) !== 0 &&
      (audio[i + 2] & 0xf0) !== 0xf0 && (audio[i + 2] & 0x0c) !== 0x0c
    ) return true;
  }
  return false;
}

function readV1(v1: Uint8Array): Fields {
  const text = (at: number, n: number): string => latin1(v1.subarray(at, at + n)).split('\u0000')[0].trimEnd();
  const hasTrack = v1[125] === 0 && v1[126] !== 0;
  return {
    title: text(3, 30), artist: text(33, 30), album: text(63, 30), year: text(93, 4),
    comment: text(97, hasTrack ? 28 : 30), track: hasTrack ? String(v1[126]) : '', genre: GENRES[v1[127]] ?? '',
  };
}

const usable = (frames: readonly Frame[], id: string): Frame | undefined => frames.find((f) => f.id === id && f.format === 0);
const mainComment = (frames: readonly Frame[]): Frame | undefined =>
  frames.find((f) => f.id === 'COMM' && f.format === 0 && readComment(f.data).description === '');
const coverFrame = (frames: readonly Frame[]): Frame | undefined => {
  const all = frames.filter((f) => f.id === 'APIC' && f.format === 0);
  return all.find((f) => readPicture(f.data).type === 3) ?? all[0];
};

function dateValue(frames: readonly Frame[]): string {
  const full = textValue(usable(frames, 'TDRC'));
  if (full) return full;
  const year = textValue(usable(frames, 'TYER'));
  const day = /^(\d{2})(\d{2})$/.exec(textValue(usable(frames, 'TDAT')));
  if (!/^\d{4}$/.test(year) || !day) return year;
  const time = /^(\d{2})(\d{2})$/.exec(textValue(usable(frames, 'TIME')));
  return `${year}-${day[2]}-${day[1]}` + (time ? `T${time[1]}:${time[2]}` : '');
}

function frameFields(frames: readonly Frame[]): Fields {
  const comment = mainComment(frames);
  return {
    title: textValue(usable(frames, 'TIT2')),
    artist: textValue(usable(frames, 'TPE1')),
    album: textValue(usable(frames, 'TALB')),
    year: dateValue(frames),
    track: textValue(usable(frames, 'TRCK')),
    genre: genreName(textValue(usable(frames, 'TCON'))),
    comment: comment ? readComment(comment.data).text : '',
  };
}

export function readMp3(bytes: Uint8Array): Mp3 {
  if (bytes.length > MAX_FILE) throw new Mp3Error('tooBig');
  let start = 0;
  let tag: Tag | null = null;
  const lost: string[] = [];
  while (ascii(bytes, start, 3) === 'ID3') {
    const next = readTag(bytes, start);
    if (tag) lost.push('ID3v2');
    else tag = next;
    start += next.size;
  }
  let end = bytes.length;
  let v1: Uint8Array | null = null;
  if (end - start >= 128 && ascii(bytes, end - 128, 3) === 'TAG') {
    v1 = bytes.subarray(end - 128);
    end -= 128;
  }
  // tag v2.4 in coda, riconoscibile dal piè «3DI»
  if (end - start >= 20 && ascii(bytes, end - 10, 3) === '3DI') {
    const at = end - 20 - syncsafe(bytes, end - 4);
    if (at >= start && ascii(bytes, at, 3) === 'ID3') {
      const tail = readTag(bytes.subarray(0, end), at);
      if (tag) lost.push('ID3v2');
      else tag = tail;
      end = at;
    }
  }
  const audio = bytes.subarray(start, end);
  if (!looksLikeMpeg(audio)) throw new Mp3Error('notMp3');
  const frames = tag?.frames ?? [];
  const fields = frameFields(frames);
  if (v1) {
    const old = readV1(v1);
    for (const f of FIELDS) fields[f] ||= old[f];
  }
  const cover = coverFrame(frames);
  const picture = cover ? readPicture(cover.data) : null;
  return {
    version: tag?.version ?? null,
    frames,
    audio,
    v1,
    fields,
    cover: picture ? { mime: picture.mime, data: picture.data } : null,
    lost: [...(tag?.lost ?? []), ...lost],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Scrittura

const ONLY_V3 = ['RVAD', 'EQUA', 'TRDA', 'TSIZ'];
const ONLY_V4 = ['RVA2', 'EQU2', 'ASPI', 'SEEK', 'SIGN', 'TMCL'];
/** Frame con un byte di codifica che qui non si sanno ricodificare. */
const OPAQUE_TEXT = ['SYLT', 'GEOB', 'USER', 'OWNE', 'COMR'];

/** Porta un frame nella versione richiesta; null se non si può conservare. */
function convert(f: Frame, from: OutputVersion, to: OutputVersion): Frame | null {
  // stessa versione: il frame resta com'è (in v2.3 si correggono solo le codifiche che non esistono)
  if (from === to && (to === 4 || f.format !== 0 || (f.data[0] !== 2 && f.data[0] !== 3))) return f;
  if (f.format !== 0) return null;
  if (to === 4) {
    if (ONLY_V3.includes(f.id)) return null;
    return { ...f, id: f.id === 'TORY' ? 'TDOR' : f.id === 'IPLS' ? 'TIPL' : f.id };
  }
  if (ONLY_V4.includes(f.id)) return null;
  const id = f.id === 'TDOR' ? 'TORY' : f.id === 'TIPL' ? 'IPLS' : f.id;
  if (f.data[0] !== 2 && f.data[0] !== 3) return { ...f, id };
  const status = f.status;
  if (id === 'COMM' || id === 'USLT') {
    const c = readComment(f.data);
    return { ...commentFrame(c.lang, c.description, c.text, 3, id), status };
  }
  if (id === 'APIC') {
    const p = readPicture(f.data);
    return { ...pictureFrame(p.mime, p.type, p.description, p.data, 3), status };
  }
  if (id === 'WXXX') {
    const [desc, url] = splitString(f.data.subarray(1), f.data[0]);
    return { id, status, format: 0, data: concat([[1], encodeString(decodeString(desc, f.data[0]), 3), [0, 0], url]) };
  }
  if (id.startsWith('T') || id === 'IPLS') {
    const values = textValues(f.data);
    if (id === 'TORY') values[0] = values[0].slice(0, 4);
    // TXXX e le liste di persone usano il terminatore per separare le parti; negli altri testi v2.3 si usa «/»
    const text = values.join(id === 'TXXX' || id === 'IPLS' ? '\u0000' : '/');
    return { ...textFrame(id, text, 3), status };
  }
  return OPAQUE_TEXT.includes(id) ? null : { ...f, id };
}

function dateFrames(value: string, v: OutputVersion): Frame[] {
  if (v === 4) return [textFrame('TDRC', value, v)];
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2})(?::(\d{2}))?)?)?)?/.exec(value);
  if (!m) return [textFrame('TYER', value, v)];
  const out = [textFrame('TYER', m[1], v)];
  if (m[3]) out.push(textFrame('TDAT', m[3] + m[2], v));
  if (m[3] && m[4]) out.push(textFrame('TIME', m[4] + (m[5] ?? '00'), v));
  return out;
}

const FIELD_ID: Record<Exclude<Field, 'year' | 'comment'>, string> = { title: 'TIT2', artist: 'TPE1', album: 'TALB', track: 'TRCK', genre: 'TCON' };
const DATE_IDS = ['TDRC', 'TYER', 'TDAT', 'TIME'];

export interface Edit {
  fields: Fields;
  /** undefined = copertina invariata; null = togli tutte le immagini. */
  cover?: Picture | null;
}
export interface Written {
  bytes: Uint8Array;
  /** Frame che non è stato possibile portare nella versione scelta. */
  dropped: string[];
}

export function buildFrames(mp3: Mp3, edit: Edit, to: OutputVersion): { frames: Frame[]; dropped: string[] } {
  const from: OutputVersion = mp3.version === 4 ? 4 : 3;
  const current = frameFields(mp3.frames);
  let frames = [...mp3.frames];
  const added: Frame[] = [];
  for (const field of FIELDS) {
    const value = edit.fields[field].replace(/\u0000/g, '');
    const changed = value !== mp3.fields[field];
    // genere e data cambiano forma fra le versioni: passando da una all'altra si riscrivono
    const rewrite = changed || (from !== to && (field === 'year' || field === 'genre'));
    const missing = current[field] === '' && value !== '';
    if (!rewrite && !missing) continue;
    if (field === 'year') {
      frames = frames.filter((f) => !DATE_IDS.includes(f.id));
      if (value) added.push(...dateFrames(value, to));
    } else if (field === 'comment') {
      const old = mainComment(frames);
      frames = frames.filter((f) => f !== old);
      if (value) added.push(commentFrame(old ? readComment(old.data).lang : 'XXX', '', value, to));
    } else {
      frames = frames.filter((f) => f.id !== FIELD_ID[field]);
      if (value) added.push(textFrame(FIELD_ID[field], value, to));
    }
  }
  if (edit.cover === null) frames = frames.filter((f) => f.id !== 'APIC');
  else if (edit.cover) {
    const old = coverFrame(frames);
    frames = frames.filter((f) => f !== old);
    added.push(pictureFrame(edit.cover.mime, 3, '', edit.cover.data, to));
  }
  const out: Frame[] = [];
  const dropped: string[] = [];
  for (const f of frames) {
    const converted = convert(f, from, to);
    if (converted) out.push(converted);
    else dropped.push(f.id);
  }
  return { frames: [...out, ...added], dropped };
}

export function writeTag(frames: readonly Frame[], v: OutputVersion): Uint8Array {
  if (frames.length === 0) return new Uint8Array(0);
  const parts = frames.map((f) => {
    const status = v === 3 ? (f.status << 1) & 0xe0 : f.status;
    const size = v === 3 ? toUint32(f.data.length) : toSyncsafe(f.data.length);
    return concat([[...f.id].map((c) => c.charCodeAt(0)), size, [status, f.format], f.data]);
  });
  const body = concat(parts);
  if (body.length >= 1 << 28) throw new Mp3Error('tooBig');
  return concat([[0x49, 0x44, 0x33, v, 0, 0], toSyncsafe(body.length), body]);
}

/** ID3v1.1: campi di 30 caratteri Latin-1; ciò che non ci sta viene troncato o sostituito con «?». */
export function writeV1(fields: Fields): Uint8Array {
  const out = new Uint8Array(128);
  const put = (at: number, n: number, text: string): void => {
    [...text].slice(0, n).forEach((ch, i) => (out[at + i] = ch.charCodeAt(0) <= 0xff ? ch.charCodeAt(0) : 0x3f));
  };
  put(0, 3, 'TAG');
  put(3, 30, fields.title);
  put(33, 30, fields.artist);
  put(63, 30, fields.album);
  put(93, 4, fields.year);
  const track = Number.parseInt(fields.track, 10);
  const numbered = track >= 1 && track <= 255;
  put(97, numbered ? 28 : 30, fields.comment);
  if (numbered) out[126] = track;
  const genre = GENRES.findIndex((g) => g.toLowerCase() === fields.genre.toLowerCase());
  out[127] = genre < 0 ? 255 : genre;
  return out;
}

export function writeMp3(mp3: Mp3, edit: Edit, version: OutputVersion, v1: V1Mode): Written {
  const { frames, dropped } = buildFrames(mp3, edit, version);
  const untouched = FIELDS.every((f) => edit.fields[f] === mp3.fields[f]);
  let tail = new Uint8Array(0);
  if (v1 === 'add' || (v1 === 'keep' && mp3.v1)) tail = new Uint8Array(untouched && mp3.v1 ? mp3.v1 : writeV1(edit.fields));
  return { bytes: concat([writeTag(frames, version), mp3.audio, tail]), dropped };
}

// ---------------------------------------------------------------------------------------------------------------
// Nomi dei file e immagini

/** Modello con {title} {artist} {album} {year} {track} {genre}; {track} ha due cifre. Vuoto = nome originale. */
export function fileName(template: string, fields: Fields, original: string): string {
  const number = /^\d+/.exec(fields.track)?.[0] ?? '';
  const values: Record<string, string> = { ...fields, track: number ? number.padStart(2, '0') : '' };
  const name = template
    .replace(/\{(title|artist|album|year|track|genre)\}/g, (_, key: string) => values[key])
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    // separatori rimasti soli per un campo vuoto
    .replace(/^[\s._-]+|[\s_-]+$/g, '')
    .slice(0, 150);
  return name ? `${name.replace(/\.mp3$/i, '')}.mp3` : original;
}

/** Aggiunge « (2)», « (3)»… ai nomi ripetuti, senza badare alle maiuscole. */
export function uniqueNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const dot = name.lastIndexOf('.');
    const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    let candidate = name;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${base} (${n})${ext}`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

/** Tipo dell'immagine dai primi byte (solo JPEG e PNG, quelli che tutti i lettori mostrano). */
export function imageType(data: Uint8Array): 'image/jpeg' | 'image/png' | null {
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  return data[0] === 0x89 && ascii(data, 1, 3) === 'PNG' ? 'image/png' : null;
}
