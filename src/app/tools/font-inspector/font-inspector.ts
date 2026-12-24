// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { unzlibSync } from 'fflate';

export const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_TABLE_BYTES = 100 * 1024 * 1024;
const MAX_TABLES = 512;

export type FontFormat = 'ttf' | 'otf' | 'ttc' | 'woff' | 'woff2';
export type FontErrorCode = 'empty' | 'tooBig' | 'notFont' | 'corrupt';

export class FontError extends Error {
  constructor(readonly code: FontErrorCode) {
    super(code);
  }
}

export type Range = readonly [number, number];

export interface Axis {
  tag: string;
  name: string;
  min: number;
  def: number;
  max: number;
}

export interface NamedInstance {
  name: string;
  coords: number[];
}

export interface Metrics {
  unitsPerEm?: number;
  ascender?: number;
  descender?: number;
  lineGap?: number;
  typoAscender?: number;
  typoDescender?: number;
  typoLineGap?: number;
  winAscent?: number;
  winDescent?: number;
  xHeight?: number;
  capHeight?: number;
  weightClass?: number;
  widthClass?: number;
  italicAngle?: number;
  glyphs?: number;
}

export type Embedding = 'installable' | 'restricted' | 'preview' | 'editable';

export interface FontInfo {
  format: FontFormat;
  /** Contorni: TrueType (glyf) o PostScript (CFF). */
  outlines: 'truetype' | 'cff';
  /** Numero di font in una raccolta TTC (si analizza il primo). */
  faces: number;
  tables: string[];
  /** Falso quando le tabelle non si possono leggere (WOFF2 senza Brotli nel browser). */
  readable: boolean;
  /** Voci della tabella `name`, per identificativo. */
  names: Map<number, string>;
  metrics: Metrics;
  italic: boolean;
  monospace: boolean;
  embedding?: Embedding;
  vendor?: string;
  created?: string;
  axes: Axis[];
  instances: NamedInstance[];
  /** Funzioni OpenType (GSUB e GPOS), senza doppioni. */
  features: string[];
  scripts: string[];
  /** Intervalli di caratteri coperti, ordinati e senza sovrapposizioni. */
  ranges: Range[];
}

/** Decompressore Brotli (serve solo per WOFF2); `null` se non disponibile. */
export type Brotli = (data: Uint8Array, maxLength: number) => Promise<Uint8Array | null>;

/** Usa il Brotli del browser, quando c'è. */
export const browserBrotli: Brotli = async (data, maxLength) => {
  let stream: DecompressionStream;
  try {
    stream = new DecompressionStream('brotli' as CompressionFormat);
  } catch {
    return null;
  }
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(stream).getReader();
  const out = new Uint8Array(maxLength);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > maxLength) {
      await reader.cancel();
      throw new FontError('corrupt');
    }
    out.set(value, length);
    length += value.length;
  }
  return out.subarray(0, length);
};

const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);
const tagAt = (b: Uint8Array, at: number): string => {
  if (at + 4 > b.length) throw new FontError('corrupt');
  return String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
};
const slice = (b: Uint8Array, at: number, length: number): Uint8Array => {
  if (at < 0 || length < 0 || at + length > b.length) throw new FontError('corrupt');
  return b.subarray(at, at + length);
};

interface Container {
  format: FontFormat;
  flavor: string;
  faces: number;
  tags: string[];
  tables: Map<string, Uint8Array> | null;
}

const isSfnt = (flavor: string): boolean => flavor === '\u0000\u0001\u0000\u0000' || flavor === 'OTTO' || flavor === 'true';

function readSfnt(file: Uint8Array, start: number): { flavor: string; tables: Map<string, Uint8Array> } {
  const v = view(file);
  const flavor = tagAt(file, start);
  if (!isSfnt(flavor)) throw new FontError('corrupt');
  const count = v.getUint16(start + 4);
  if (count === 0 || count > MAX_TABLES) throw new FontError('corrupt');
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    const at = start + 12 + i * 16;
    tables.set(tagAt(file, at), slice(file, v.getUint32(at + 8), v.getUint32(at + 12)));
  }
  return { flavor, tables };
}

function readWoff(file: Uint8Array): Container {
  const v = view(file);
  const flavor = tagAt(file, 4);
  const count = v.getUint16(12);
  if (count === 0 || count > MAX_TABLES) throw new FontError('corrupt');
  const tables = new Map<string, Uint8Array>();
  let total = 0;
  for (let i = 0; i < count; i++) {
    const at = 44 + i * 20;
    const tag = tagAt(file, at);
    const compLength = v.getUint32(at + 8);
    const length = v.getUint32(at + 12);
    total += length;
    if (total > MAX_TABLE_BYTES || compLength > length) throw new FontError('corrupt');
    const data = slice(file, v.getUint32(at + 4), compLength);
    if (compLength === length) {
      tables.set(tag, data);
      continue;
    }
    const out = unzlibSync(data, { out: new Uint8Array(length) });
    if (out.length !== length) throw new FontError('corrupt');
    tables.set(tag, out);
  }
  return { format: 'woff', flavor, faces: 1, tags: [...tables.keys()], tables };
}

/** Elenco dei tag noti di WOFF2, nell'ordine della specifica. */
const WOFF2_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT',
  'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH',
  'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar',
  'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
];

async function readWoff2(file: Uint8Array, brotli: Brotli): Promise<Container> {
  const v = view(file);
  const flavor = tagAt(file, 4);
  const count = v.getUint16(12);
  if (count === 0 || count > MAX_TABLES) throw new FontError('corrupt');
  const compressedLength = v.getUint32(20);
  // le raccolte WOFF2 hanno un indice in più: si mostra solo l'anteprima
  const collection = flavor === 'ttcf';
  let at = 48;
  const base128 = (): number => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      if (at >= file.length) break;
      const byte = file[at++];
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new FontError('corrupt');
  };
  const entries: { tag: string; length: number }[] = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (at >= file.length) throw new FontError('corrupt');
    const flags = file[at++];
    let tag = WOFF2_TAGS[flags & 0x3f];
    if (tag === undefined) {
      tag = tagAt(file, at);
      at += 4;
    }
    const version = flags >> 6;
    let length = base128();
    // glyf e loca sono trasformate con la versione 0, le altre tabelle con una versione diversa da 0
    const transformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    if (transformed) length = base128();
    total += length;
    if (total > MAX_TABLE_BYTES) throw new FontError('corrupt');
    entries.push({ tag, length });
  }
  const tags = entries.map((e) => e.tag);
  const container: Container = { format: 'woff2', flavor, faces: 1, tags, tables: null };
  if (collection) return container;
  const data = await brotli(slice(file, at, compressedLength), total);
  if (data === null) return container;
  const tables = new Map<string, Uint8Array>();
  let offset = 0;
  for (const e of entries) {
    tables.set(e.tag, slice(data, offset, e.length));
    offset += e.length;
  }
  return { ...container, tables };
}

async function readContainer(file: Uint8Array, brotli: Brotli): Promise<Container> {
  const signature = tagAt(file, 0);
  if (signature === 'wOFF') return readWoff(file);
  if (signature === 'wOF2') return readWoff2(file, brotli);
  if (signature === 'ttcf') {
    const v = view(file);
    const faces = v.getUint32(8);
    if (faces === 0) throw new FontError('corrupt');
    const { flavor, tables } = readSfnt(file, v.getUint32(12));
    return { format: 'ttc', flavor, faces, tags: [...tables.keys()], tables };
  }
  if (!isSfnt(signature)) throw new FontError('notFont');
  const { flavor, tables } = readSfnt(file, 0);
  return { format: flavor === 'OTTO' ? 'otf' : 'ttf', flavor, faces: 1, tags: [...tables.keys()], tables };
}

function parseNames(table: Uint8Array): Map<number, string> {
  const v = view(table);
  const count = v.getUint16(2);
  const strings = v.getUint16(4);
  const best = new Map<number, { score: number; text: string }>();
  const utf16 = new TextDecoder('utf-16be');
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    const platform = v.getUint16(at);
    const encoding = v.getUint16(at + 2);
    const language = v.getUint16(at + 4);
    const id = v.getUint16(at + 6);
    // preferenza: Windows inglese, Unicode, Macintosh Roman inglese, poi le altre lingue
    let score = 0;
    if (platform === 3) score = language === 0x409 ? 4 : 1;
    else if (platform === 0) score = 3;
    else if (platform === 1 && encoding === 0) score = language === 0 ? 2 : 0;
    else continue;
    if ((best.get(id)?.score ?? -1) >= score) continue;
    const raw = slice(table, strings + v.getUint16(at + 10), v.getUint16(at + 8));
    const text = (platform === 1 ? new TextDecoder('macintosh').decode(raw) : utf16.decode(raw)).replace(/\u0000/g, '').trim();
    if (text) best.set(id, { score, text: text.slice(0, 4000) });
  }
  return new Map([...best].map(([id, e]) => [id, e.text]));
}

/** Ordina e unisce intervalli sovrapposti o contigui. */
export function mergeRanges(ranges: readonly Range[]): Range[] {
  const out: [number, number][] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

export function parseCmap(table: Uint8Array): Range[] {
  const v = view(table);
  const count = v.getUint16(2);
  let chosen: { score: number; offset: number } | null = null;
  for (let i = 0; i < count; i++) {
    const at = 4 + i * 8;
    const platform = v.getUint16(at);
    const encoding = v.getUint16(at + 2);
    const offset = v.getUint32(at + 4);
    const format = v.getUint16(offset);
    if (![0, 4, 6, 12, 13].includes(format)) continue;
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    const score = (unicode ? 100 : platform === 3 ? 50 : 0) + (format === 12 ? 20 : format === 4 ? 10 : 0);
    if (!chosen || score > chosen.score) chosen = { score, offset };
  }
  if (!chosen) return [];
  const o = chosen.offset;
  const format = v.getUint16(o);
  const ranges: [number, number][] = [];
  const add = (c: number): void => {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === c - 1) last[1] = c;
    else ranges.push([c, c]);
  };
  if (format === 0) {
    for (let c = 0; c < 256; c++) if (table[o + 6 + c]) add(c);
  } else if (format === 6) {
    const first = v.getUint16(o + 6);
    const n = v.getUint16(o + 8);
    for (let i = 0; i < n; i++) if (v.getUint16(o + 10 + i * 2) !== 0) add(first + i);
  } else if (format === 4) {
    const n = v.getUint16(o + 6) / 2;
    let previousEnd = -1;
    for (let i = 0; i < n; i++) {
      const end = v.getUint16(o + 14 + i * 2);
      const start = v.getUint16(o + 16 + n * 2 + i * 2);
      // i segmenti devono essere crescenti: scartare gli altri evita anche cicli enormi su file costruiti apposta
      if (start <= previousEnd || end < start) continue;
      previousEnd = end;
      const delta = v.getUint16(o + 16 + n * 4 + i * 2);
      const offsetAt = o + 16 + n * 6 + i * 2;
      const rangeOffset = v.getUint16(offsetAt);
      for (let c = start; c <= end && c < 0xffff; c++) {
        let glyph = rangeOffset === 0 ? (c + delta) & 0xffff : v.getUint16(offsetAt + rangeOffset + (c - start) * 2);
        if (rangeOffset !== 0 && glyph !== 0) glyph = (glyph + delta) & 0xffff;
        if (glyph !== 0) add(c);
      }
    }
  } else {
    const groups = v.getUint32(o + 12);
    for (let i = 0; i < groups; i++) {
      const at = o + 16 + i * 12;
      let start = v.getUint32(at);
      const end = Math.min(v.getUint32(at + 4), 0x10ffff);
      const glyph = v.getUint32(at + 8);
      // il glifo 0 è il segnaposto dei caratteri mancanti
      if (glyph === 0) {
        if (format === 13) continue;
        start++;
      }
      if (start <= end) ranges.push([start, end]);
    }
  }
  return mergeRanges(ranges);
}

const fixed = (v: DataView, at: number): number => Math.round((v.getInt32(at) / 65536) * 1000) / 1000;

function parseFvar(table: Uint8Array, names: Map<number, string>): Pick<FontInfo, 'axes' | 'instances'> {
  const v = view(table);
  const start = v.getUint16(4);
  const axisCount = v.getUint16(8);
  const axisSize = v.getUint16(10);
  const instanceCount = v.getUint16(12);
  const instanceSize = v.getUint16(14);
  if (axisCount > 64 || axisSize < 20) throw new FontError('corrupt');
  const axes: Axis[] = [];
  for (let i = 0; i < axisCount; i++) {
    const at = start + i * axisSize;
    const tag = tagAt(table, at);
    axes.push({ tag, name: names.get(v.getUint16(at + 18)) ?? tag, min: fixed(v, at + 4), def: fixed(v, at + 8), max: fixed(v, at + 12) });
  }
  const instances: NamedInstance[] = [];
  for (let i = 0; i < Math.min(instanceCount, 500); i++) {
    const at = start + axisCount * axisSize + i * instanceSize;
    const coords = axes.map((_, a) => fixed(v, at + 4 + a * 4));
    instances.push({ name: names.get(v.getUint16(at)) ?? String(i + 1), coords });
  }
  return { axes, instances };
}

/** Tag di lingue (ScriptList) e funzioni (FeatureList) di GSUB o GPOS. */
function parseLayout(table: Uint8Array): { scripts: string[]; features: string[] } {
  const v = view(table);
  const list = (offset: number): string[] => {
    if (offset === 0) return [];
    const count = v.getUint16(offset);
    return Array.from({ length: count }, (_, i) => tagAt(table, offset + 2 + i * 6));
  };
  return { scripts: list(v.getUint16(4)), features: list(v.getUint16(6)) };
}

/** Data delle tabelle sfnt: secondi dal 1º gennaio 1904. */
function fontDate(v: DataView, at: number): string | undefined {
  const seconds = v.getUint32(at) * 2 ** 32 + v.getUint32(at + 4);
  if (seconds === 0) return undefined;
  const date = new Date(Date.UTC(1904, 0, 1) + seconds * 1000);
  const year = date.getUTCFullYear();
  return year >= 1970 && year <= 2200 ? date.toISOString().slice(0, 10) : undefined;
}

export function embeddingOf(fsType: number): Embedding {
  if (fsType & 0x0008) return 'editable';
  if (fsType & 0x0004) return 'preview';
  if (fsType & 0x0002) return 'restricted';
  return 'installable';
}

function describe(container: Container): FontInfo {
  const info: FontInfo = {
    format: container.format,
    outlines: container.flavor === 'OTTO' ? 'cff' : 'truetype',
    faces: container.faces,
    tables: [...container.tags].sort(),
    readable: container.tables !== null,
    names: new Map(),
    metrics: {},
    italic: false,
    monospace: false,
    axes: [],
    instances: [],
    features: [],
    scripts: [],
    ranges: [],
  };
  const tables = container.tables;
  if (!tables) return info;
  const m = info.metrics;
  const read = (tag: string, use: (v: DataView, table: Uint8Array) => void): void => {
    const table = tables.get(tag);
    if (table) use(view(table), table);
  };
  read('name', (_, t) => (info.names = parseNames(t)));
  read('head', (v) => {
    m.unitsPerEm = v.getUint16(18);
    info.created = fontDate(v, 20);
    info.italic = (v.getUint16(44) & 2) !== 0;
  });
  read('hhea', (v) => {
    m.ascender = v.getInt16(4);
    m.descender = v.getInt16(6);
    m.lineGap = v.getInt16(8);
  });
  read('maxp', (v) => (m.glyphs = v.getUint16(4)));
  read('post', (v) => {
    m.italicAngle = fixed(v, 4);
    info.monospace = v.getUint32(12) !== 0;
  });
  read('OS/2', (v, t) => {
    m.weightClass = v.getUint16(4);
    m.widthClass = v.getUint16(6);
    info.embedding = embeddingOf(v.getUint16(8));
    const vendor = tagAt(t, 58).replace(/[^\x21-\x7e]/g, '');
    info.vendor = vendor || undefined;
    info.italic ||= (v.getUint16(62) & 1) !== 0;
    // le tabelle più vecchie (68 byte) si fermano prima di queste voci
    if (t.length >= 78) {
      m.typoAscender = v.getInt16(68);
      m.typoDescender = v.getInt16(70);
      m.typoLineGap = v.getInt16(72);
      m.winAscent = v.getUint16(74);
      m.winDescent = v.getUint16(76);
    }
    if (v.getUint16(0) >= 2 && t.length >= 90) {
      m.xHeight = v.getInt16(86);
      m.capHeight = v.getInt16(88);
    }
  });
  read('cmap', (_, t) => (info.ranges = parseCmap(t)));
  read('fvar', (_, t) => Object.assign(info, parseFvar(t, info.names)));
  const features = new Set<string>();
  const scripts = new Set<string>();
  for (const tag of ['GSUB', 'GPOS']) {
    read(tag, (_, t) => {
      const layout = parseLayout(t);
      layout.features.forEach((f) => features.add(f));
      layout.scripts.forEach((s) => scripts.add(s.trim()));
    });
  }
  info.features = [...features].sort();
  info.scripts = [...scripts].sort();
  return info;
}

/** Legge un font TTF, OTF, TTC, WOFF o WOFF2; lancia `FontError`. */
export async function parseFont(file: Uint8Array, brotli: Brotli = browserBrotli): Promise<FontInfo> {
  if (file.length === 0) throw new FontError('empty');
  if (file.length > MAX_FILE_BYTES) throw new FontError('tooBig');
  if (file.length < 12) throw new FontError('notFont');
  try {
    return describe(await readContainer(file, brotli));
  } catch (error) {
    // letture fuori dai limiti (DataView) e flussi compressi rovinati
    throw error instanceof FontError ? error : new FontError('corrupt');
  }
}

export function countCharacters(ranges: readonly Range[]): number {
  return ranges.reduce((sum, [a, b]) => sum + b - a + 1, 0);
}

export const BLOCKS: readonly { id: string; from: number; to: number }[] = [
  { id: 'basicLatin', from: 0x20, to: 0x7e },
  { id: 'latin1', from: 0xa0, to: 0xff },
  { id: 'latinExt', from: 0x100, to: 0x24f },
  { id: 'greek', from: 0x370, to: 0x3ff },
  { id: 'cyrillic', from: 0x400, to: 0x4ff },
  { id: 'hebrew', from: 0x590, to: 0x5ff },
  { id: 'arabic', from: 0x600, to: 0x6ff },
  { id: 'devanagari', from: 0x900, to: 0x97f },
  { id: 'thai', from: 0xe00, to: 0xe7f },
  { id: 'punctuation', from: 0x2000, to: 0x206f },
  { id: 'currency', from: 0x20a0, to: 0x20cf },
  { id: 'arrows', from: 0x2190, to: 0x21ff },
  { id: 'math', from: 0x2200, to: 0x22ff },
  { id: 'box', from: 0x2500, to: 0x257f },
  { id: 'kana', from: 0x3040, to: 0x30ff },
  { id: 'cjk', from: 0x4e00, to: 0x9fff },
  { id: 'hangul', from: 0xac00, to: 0xd7af },
  { id: 'private', from: 0xe000, to: 0xf8ff },
  { id: 'emoji', from: 0x1f300, to: 0x1faff },
];

export function blockCoverage(ranges: readonly Range[]): { id: string; covered: number; size: number }[] {
  return BLOCKS.map((b) => ({
    id: b.id,
    size: b.to - b.from + 1,
    covered: ranges.reduce((sum, [a, z]) => sum + Math.max(0, Math.min(z, b.to) - Math.max(a, b.from) + 1), 0),
  })).filter((b) => b.covered > 0);
}

/** I primi `limit` caratteri visibili coperti dal font. */
export function sampleCharacters(ranges: readonly Range[], limit: number): { code: number; char: string; hex: string }[] {
  const out: { code: number; char: string; hex: string }[] = [];
  for (const [from, to] of ranges) {
    for (let code = from; code <= to && out.length < limit; code++) {
      const char = String.fromCodePoint(code);
      // controlli, spazi, formattazione e surrogati non hanno nulla da mostrare
      if (/[\p{Cc}\p{Cf}\p{Cs}\p{Z}]/u.test(char)) continue;
      out.push({ code, char, hex: hex(code) });
    }
    if (out.length >= limit) break;
  }
  return out;
}

const hex = (code: number): string => 'U+' + code.toString(16).toUpperCase().padStart(4, '0');

export function unicodeRange(ranges: readonly Range[]): string {
  return ranges.map(([a, b]) => (a === b ? hex(a) : `${hex(a)}-${b.toString(16).toUpperCase().padStart(4, '0')}`)).join(', ');
}

export function familyName(info: FontInfo, fallback: string): string {
  return info.names.get(16) ?? info.names.get(1) ?? fallback;
}

const cssString = (text: string): string => `"${text.replace(/["\\]/g, '\\$&').replace(/[\u0000-\u001f\u007f]/g, ' ')}"`;
const CSS_FORMATS: Record<FontFormat, string> = { ttf: 'truetype', otf: 'opentype', ttc: 'collection', woff: 'woff', woff2: 'woff2' };
const STRETCH = [50, 62.5, 75, 87.5, 100, 112.5, 125, 150, 200];

export function fontFaceCss(info: FontInfo, fileName: string, withRange: boolean): string {
  const axis = (tag: string): Axis | undefined => info.axes.find((a) => a.tag === tag);
  const lines = [`  font-family: ${cssString(familyName(info, fileName.replace(/\.[^.]+$/, '')))};`];
  lines.push(`  src: url(${cssString(fileName)}) format("${CSS_FORMATS[info.format]}");`);
  if (info.readable) {
    const wght = axis('wght');
    lines.push(`  font-weight: ${wght ? `${wght.min} ${wght.max}` : info.metrics.weightClass || 400};`);
    const slnt = axis('slnt');
    // in CSS l'angolo di «oblique» è positivo verso destra, l'asse slnt al contrario
    if (slnt) lines.push(`  font-style: oblique ${0 - slnt.max}deg ${0 - slnt.min}deg;`);
    else lines.push(`  font-style: ${info.italic ? 'italic' : 'normal'};`);
    const wdth = axis('wdth');
    const stretch = STRETCH[(info.metrics.widthClass ?? 5) - 1];
    if (wdth) lines.push(`  font-stretch: ${wdth.min}% ${wdth.max}%;`);
    else if (stretch !== undefined && stretch !== 100) lines.push(`  font-stretch: ${stretch}%;`);
  }
  lines.push('  font-display: swap;');
  if (withRange && info.ranges.length > 0) lines.push(`  unicode-range: ${unicodeRange(info.ranges)};`);
  return `@font-face {\n${lines.join('\n')}\n}\n`;
}
