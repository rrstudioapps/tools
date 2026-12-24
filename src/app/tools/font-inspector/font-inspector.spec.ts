// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { zlibSync } from 'fflate';
import {
  FontError, blockCoverage, countCharacters, embeddingOf, fontFaceCss, mergeRanges, parseCmap, parseFont, sampleCharacters,
  unicodeRange, type Brotli,
} from './font-inspector';

/** Byte da una sequenza di campi big-endian: [dimensione, valore]. */
function be(...fields: [1 | 2 | 4, number][]): number[] {
  return fields.flatMap(([size, value]) => Array.from({ length: size }, (_, i) => (value >>> (8 * (size - 1 - i))) & 0xff));
}
const u16 = (...values: number[]): number[] => values.flatMap((v) => be([2, v & 0xffff]));
const u32 = (...values: number[]): number[] => values.flatMap((v) => be([4, v]));
const chars = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const utf16 = (text: string): number[] => u16(...chars(text));

/** Tabella cmap con l'esempio di formato 4 della specifica OpenType (segmenti 10-20, 30-90, 100-153). */
const CMAP4 = Uint8Array.from([
  ...u16(0, 1, 3, 1),
  ...u32(12),
  ...u16(4, 48, 0, 8, 8, 2, 0),
  ...u16(20, 90, 153, 0xffff, 0),
  ...u16(10, 30, 100, 0xffff),
  ...u16(-9, -18, -27, 1),
  ...u16(0, 0, 0, 0),
]);

function nameTable(entries: [platform: number, language: number, id: number, text: string][]): number[] {
  const strings: number[] = [];
  const records = entries.flatMap(([platform, language, id, text]) => {
    const bytes = platform === 1 ? chars(text) : utf16(text);
    const record = u16(platform, platform === 3 ? 1 : 0, language, id, bytes.length, strings.length);
    strings.push(...bytes);
    return record;
  });
  return [...u16(0, entries.length, 6 + records.length), ...records, ...strings];
}

function tables(): Record<string, number[]> {
  const head = new Array<number>(54).fill(0);
  head.splice(18, 2, ...u16(1000));
  // 1º gennaio 2000 in secondi dal 1904
  head.splice(20, 8, ...u32(0, 3029529600));
  const os2 = new Array<number>(96).fill(0);
  os2.splice(0, 2, ...u16(4));
  os2.splice(4, 6, ...u16(700, 5, 8));
  os2.splice(58, 4, ...chars('RRST'));
  os2.splice(86, 4, ...u16(500, 700));
  const fvar = [
    ...u16(1, 0, 16, 2, 1, 20, 1, 8),
    ...chars('wght'),
    ...u32(100 * 65536, 400 * 65536, 900 * 65536),
    ...u16(0, 256),
    ...u16(257, 0),
    ...u32(700 * 65536),
  ];
  const gsub = [...u16(1, 0, 10, 24, 0), ...u16(2), ...chars('DFLT'), ...u16(0), ...chars('latn'), ...u16(0), ...u16(2), ...chars('smcp'), ...u16(0), ...chars('liga'), ...u16(0)];
  return {
    'OS/2': os2,
    GSUB: gsub,
    cmap: [...CMAP4],
    fvar,
    head,
    hhea: [...u32(65536), ...u16(800, -200, 90), ...new Array<number>(26).fill(0)],
    maxp: [...u32(0x5000), ...u16(128)],
    name: nameTable([
      [1, 0, 1, 'Mac Family'],
      [3, 0x410, 1, 'Famiglia'],
      [3, 0x409, 1, 'Test "Sans"'],
      [3, 0x409, 256, 'Peso'],
      [3, 0x409, 257, 'Grassetto'],
    ]),
  };
}

function sfnt(all: Record<string, number[]>, start = 0): Uint8Array {
  const tags = Object.keys(all);
  let offset = start + 12 + 16 * tags.length;
  const directory: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    directory.push(...chars(tag), ...u32(0, offset, all[tag].length));
    const padded = [...all[tag], ...new Array<number>((4 - (all[tag].length % 4)) % 4).fill(0)];
    data.push(...padded);
    offset += padded.length;
  }
  return Uint8Array.from([...u32(65536), ...u16(tags.length, 0, 0, 0), ...directory, ...data]);
}

function woff(all: Record<string, number[]>): Uint8Array {
  const tags = Object.keys(all);
  let offset = 44 + 20 * tags.length;
  const directory: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const raw = Uint8Array.from(all[tag]);
    const packed = zlibSync(raw);
    const stored = packed.length < raw.length ? packed : raw;
    directory.push(...chars(tag), ...u32(offset, stored.length, raw.length, 0));
    data.push(...stored);
    offset += stored.length;
  }
  return Uint8Array.from([...chars('wOFF'), ...u32(65536, offset), ...u16(tags.length, 0), ...new Array<number>(28).fill(0), ...directory, ...data]);
}

function woff2(all: Record<string, number[]>): Uint8Array {
  const known: Record<string, number> = { cmap: 0, head: 1, hhea: 2, maxp: 4, name: 5, 'OS/2': 6, GSUB: 28, fvar: 47 };
  const base128 = (n: number): number[] => (n < 128 ? [n] : [...base128(Math.floor(n / 128)).map((b) => b | 0x80), n % 128]);
  const directory = Object.keys(all).flatMap((tag) => [known[tag], ...base128(all[tag].length)]);
  const packed = brotliCompressSync(Uint8Array.from(Object.values(all).flat()));
  const header = [...chars('wOF2'), ...u32(65536, 0), ...u16(Object.keys(all).length, 0), ...u32(0, packed.length), ...new Array<number>(24).fill(0)];
  return Uint8Array.from([...header, ...directory, ...packed]);
}

const brotli: Brotli = async (data) => new Uint8Array(brotliDecompressSync(data));
const code = async (bytes: Uint8Array): Promise<string> => parseFont(bytes, brotli).then(
  () => 'ok',
  (e: unknown) => (e instanceof FontError ? e.code : String(e)),
);

describe('cmap', () => {
  it("legge l'esempio di formato 4 della specifica", () => {
    expect(parseCmap(CMAP4)).toEqual([[10, 20], [30, 90], [100, 153]]);
  });

  it('legge il formato 12 e salta il glifo mancante', () => {
    const table = Uint8Array.from([...u16(0, 1, 3, 10), ...u32(12), ...u16(12, 0), ...u32(40, 0, 2, 0x41, 0x43, 0, 0x1f600, 0x1f601, 5)]);
    expect(parseCmap(table)).toEqual([[0x42, 0x43], [0x1f600, 0x1f601]]);
  });

  it('unisce gli intervalli', () => {
    expect(mergeRanges([[10, 20], [5, 9], [15, 16], [30, 31]])).toEqual([[5, 20], [30, 31]]);
  });
});

describe('parseFont', () => {
  it('legge nomi, metriche, assi e funzioni di un TTF', async () => {
    const info = await parseFont(sfnt(tables()));
    expect(info.format).toBe('ttf');
    expect(info.names.get(1)).toBe('Test "Sans"');
    expect(info.metrics).toMatchObject({ unitsPerEm: 1000, ascender: 800, descender: -200, lineGap: 90, weightClass: 700, xHeight: 500, capHeight: 700, glyphs: 128 });
    expect(info.created).toBe('2000-01-01');
    expect(info.embedding).toBe('editable');
    expect(info.vendor).toBe('RRST');
    expect(info.axes).toEqual([{ tag: 'wght', name: 'Peso', min: 100, def: 400, max: 900 }]);
    expect(info.instances).toEqual([{ name: 'Grassetto', coords: [700] }]);
    expect(info.features).toEqual(['liga', 'smcp']);
    expect(info.scripts).toEqual(['DFLT', 'latn']);
    expect(countCharacters(info.ranges)).toBe(11 + 61 + 54);
  });

  it('legge gli stessi dati da WOFF e WOFF2', async () => {
    const expected = await parseFont(sfnt(tables()));
    for (const file of [woff(tables()), woff2(tables())]) {
      const info = await parseFont(file, brotli);
      expect(info.readable).toBe(true);
      expect(info.names).toEqual(expected.names);
      expect(info.metrics).toEqual(expected.metrics);
      expect(info.ranges).toEqual(expected.ranges);
    }
  });

  it('senza Brotli elenca solo le tabelle del WOFF2', async () => {
    const info = await parseFont(woff2(tables()), async () => null);
    expect(info.readable).toBe(false);
    expect(info.tables).toContain('cmap');
    expect(info.ranges).toEqual([]);
    expect(fontFaceCss(info, 'a.woff2', true)).not.toContain('font-weight');
  });

  it('accetta la tabella OS/2 corta dei font più vecchi', async () => {
    const short = tables();
    short['OS/2'] = [...u16(0), ...short['OS/2'].slice(2, 68)];
    const { metrics } = await parseFont(sfnt(short));
    expect(metrics.weightClass).toBe(700);
    expect(metrics.typoAscender).toBeUndefined();
  });

  it('legge il primo font di una raccolta', async () => {
    const info = await parseFont(Uint8Array.from([...chars('ttcf'), ...u32(65536, 2, 20, 20), ...sfnt(tables(), 20)]));
    expect(info).toMatchObject({ format: 'ttc', faces: 2 });
  });

  it('distingue gli errori', async () => {
    expect(await code(new Uint8Array())).toBe('empty');
    expect(await code(Uint8Array.from(chars('non è un font, proprio no')))).toBe('notFont');
    expect(await code(sfnt(tables()).subarray(0, 300))).toBe('corrupt');
    expect(await code(woff(tables()).subarray(0, 200))).toBe('corrupt');
    expect(await code(woff2(tables()).subarray(0, 60))).toBe('corrupt');
  });
});

describe('CSS e copertura', () => {
  it('scrive il blocco @font-face', async () => {
    const info = await parseFont(sfnt(tables()));
    expect(fontFaceCss(info, 'test.ttf', true)).toBe(
      '@font-face {\n  font-family: "Test \\"Sans\\"";\n  src: url("test.ttf") format("truetype");\n  font-weight: 100 900;\n' +
        '  font-style: normal;\n  font-display: swap;\n  unicode-range: U+000A-0014, U+001E-005A, U+0064-0099;\n}\n',
    );
  });

  it('formatta unicode-range, blocchi e campioni', () => {
    expect(unicodeRange([[0x20, 0x20], [0x1f600, 0x1f601]])).toBe('U+0020, U+1F600-1F601');
    expect(blockCoverage([[0x20, 0xff]])).toEqual([
      { id: 'basicLatin', size: 95, covered: 95 },
      { id: 'latin1', size: 96, covered: 96 },
    ]);
    expect(sampleCharacters([[0, 0x22]], 10).map((c) => c.hex)).toEqual(['U+0021', 'U+0022']);
  });

  it('legge i permessi di incorporazione', () => {
    expect([0, 2, 4, 8].map(embeddingOf)).toEqual(['installable', 'restricted', 'preview', 'editable']);
  });
});
