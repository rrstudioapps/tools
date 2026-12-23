// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  PAGE_BYTES, SIGNATURES, asciiChar, countMatches, detectType, detectTypes, findNext, formatOffset, interpret,
  pageCount, pageRows, parseOffset, parsePattern, rangeHex, rowCount, foldsCase, localFloat, searchFrom, typeName,
} from './hex-viewer';

const bytes = (...n: number[]) => Uint8Array.from(n);
const text = (s: string) => new TextEncoder().encode(s);
const withTail = (head: number[], len = 64) => {
  const d = new Uint8Array(len);
  d.set(head);
  return d;
};
const A = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

describe('righe e pagine', () => {
  it('formatta offset e caratteri ASCII', () => {
    expect(formatOffset(255)).toBe('000000FF');
    expect(formatOffset(255, false)).toBe('000000ff');
    expect(asciiChar(0x41)).toBe('A');
    expect(asciiChar(0x7f)).toBe('.');
    expect(asciiChar(0x1f)).toBe('.');
  });

  it('crea solo le righe della pagina', () => {
    const d = new Uint8Array(PAGE_BYTES * 2 + 20);
    expect(rowCount(33)).toBe(3);
    expect(pageCount(d.length)).toBe(3);
    expect(pageCount(0)).toBe(1);
    const p0 = pageRows(d, 0);
    expect(p0.length).toBe(128);
    expect(p0[0].cells.length).toBe(16);
    const p2 = pageRows(d, 2);
    expect(p2.length).toBe(2);
    expect(p2[0].offset).toBe(formatOffset(PAGE_BYTES * 2));
    expect(p2[1].cells.length).toBe(4);
    expect(p2[1].cells[3].index).toBe(PAGE_BYTES * 2 + 19);
    expect(pageRows(new Uint8Array(0), 0)).toEqual([]);
  });
});

describe('ricerca', () => {
  it('parsePattern esadecimale e testo', () => {
    expect(parsePattern('DE ad 0xBE:ef', 'hex')).toEqual({ ok: true, bytes: bytes(0xde, 0xad, 0xbe, 0xef) });
    const t = parsePattern('Aè', 'text');
    expect(t.ok && Array.from(t.bytes)).toEqual([0x41, 0xc3, 0xa8]);
    expect(parsePattern('', 'hex')).toEqual({ ok: false, error: 'empty' });
    expect(parsePattern('  ', 'hex')).toEqual({ ok: false, error: 'empty' });
    expect(parsePattern('abc', 'hex')).toEqual({ ok: false, error: 'hex-odd' });
    expect(parsePattern('ab xz', 'hex')).toEqual({ ok: false, error: 'hex-char', pos: 4, char: 'x' });
  });

  it('trova l\'occorrenza successiva, precedente e il giro', () => {
    const d = text('abcabcab');
    const p = text('ab');
    expect(findNext(d, p, -1, false)).toEqual({ index: 0, wrapped: false });
    expect(findNext(d, p, 0, false)).toEqual({ index: 3, wrapped: false });
    expect(findNext(d, p, 6, false)).toEqual({ index: 0, wrapped: true });
    expect(findNext(d, p, 6, true)).toEqual({ index: 3, wrapped: false });
    expect(findNext(d, p, 0, true)).toEqual({ index: 6, wrapped: true });
    expect(findNext(d, text('zz'), 0, false)).toBeNull();
    expect(findNext(d, text('abcabcabc'), 0, false)).toBeNull();
    expect(findNext(d, new Uint8Array(0), 0, false)).toBeNull();
  });

  it('ignora maiuscole e minuscole solo se richiesto', () => {
    const d = text('Hello HELLO');
    expect(findNext(d, text('hello'), -1, false)).toBeNull();
    expect(findNext(d, text('hello'), -1, false, true)).toEqual({ index: 0, wrapped: false });
    expect(countMatches(d, text('hello'), true)).toEqual({ count: 2, capped: false });
  });

  it('conta anche le occorrenze sovrapposte e rispetta il limite', () => {
    expect(countMatches(text('aaaa'), text('aa'))).toEqual({ count: 3, capped: false });
    expect(countMatches(new Uint8Array(50), bytes(0), false, 10)).toEqual({ count: 10, capped: true });
    expect(countMatches(text('x'), text('y'))).toEqual({ count: 0, capped: false });
  });
});

describe('vai a offset', () => {
  it('decimale, esadecimale e fuori intervallo', () => {
    expect(parseOffset('255', 1000)).toBe(255);
    expect(parseOffset('0xFF', 1000)).toBe(255);
    expect(parseOffset('$ff', 1000)).toBe(255);
    expect(parseOffset('ffh', 1000)).toBe(255);
    expect(parseOffset(' 0x1_00 ', 1000)).toBe(256);
    expect(parseOffset('1000', 1000)).toBeNull();
    expect(parseOffset('999', 1000)).toBe(999);
    expect(parseOffset('-1', 1000)).toBeNull();
    expect(parseOffset('abc', 1000)).toBeNull();
    expect(parseOffset('', 1000)).toBeNull();
    expect(parseOffset('0', 0)).toBeNull();
  });
});

describe('magic number', () => {
  it('elenca almeno 30 formati', () => {
    expect(new Set(SIGNATURES.map((s) => s.name)).size).toBeGreaterThanOrEqual(30);
  });

  const cases: [string, number[], string][] = [
    ['PNG', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'PNG'],
    ['JPEG', [0xff, 0xd8, 0xff, 0xe0], 'JPEG'],
    ['GIF', A('GIF89a'), 'GIF (89a)'],
    ['PDF', A('%PDF-1.7'), 'PDF'],
    ['ZIP', [0x50, 0x4b, 0x03, 0x04], 'ZIP (anche docx, xlsx, jar, apk, epub)'],
    ['GZIP', [0x1f, 0x8b, 0x08, 0x00], 'GZIP'],
    ['ELF', [0x7f, 0x45, 0x4c, 0x46, 2, 1, 1], 'ELF'],
    ['MZ', A('MZ'), 'PE / eseguibile Windows (MZ)'],
    ['MP3 ID3', A('ID3'), 'MP3 (con tag ID3)'],
    ['MP3 frame', [0xff, 0xfb, 0x90, 0x00], 'MP3 (frame MPEG)'],
    ['MP4', [0, 0, 0, 0x18, ...A('ftypisom')], 'MP4 / ISO base media'],
    ['M4A', [0, 0, 0, 0x18, ...A('ftypM4A ')], 'M4A (audio MP4)'],
    ['MOV', [0, 0, 0, 0x14, ...A('ftypqt  ')], 'QuickTime (MOV)'],
    ['HEIC', [0, 0, 0, 0x18, ...A('ftypheic')], 'HEIC / HEIF'],
    ['AVIF', [0, 0, 0, 0x18, ...A('ftypavif')], 'AVIF'],
    ['WebP', [...A('RIFF'), 1, 2, 3, 4, ...A('WEBP')], 'WebP'],
    ['WAV', [...A('RIFF'), 1, 2, 3, 4, ...A('WAVE')], 'WAV'],
    ['AVI', [...A('RIFF'), 1, 2, 3, 4, ...A('AVI ')], 'AVI'],
    ['SQLite', [...A('SQLite format 3'), 0], 'SQLite'],
    ['BZIP2', A('BZh9'), 'BZIP2'],
    ['XZ', [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00], 'XZ'],
    ['7z', [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], '7-Zip'],
    ['RAR5', [...A('Rar!'), 0x1a, 0x07, 0x01, 0x00], 'RAR 5'],
    ['FLAC', A('fLaC'), 'FLAC'],
    ['Ogg', A('OggS'), 'Ogg'],
    ['MKV', [0x1a, 0x45, 0xdf, 0xa3], 'Matroska / WebM'],
    ['WASM', [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0], 'WebAssembly'],
    ['PSD', A('8BPS'), 'Photoshop (PSD)'],
    ['WOFF2', A('wOF2'), 'WOFF2'],
    ['OLE2', [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 'OLE2 (doc, xls, ppt, msi)'],
    ['TIFF', [0x49, 0x49, 0x2a, 0], 'TIFF (little endian)'],
    ['Zstd', [0x28, 0xb5, 0x2f, 0xfd], 'Zstandard'],
    ['Java class', [0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 0x34], 'Java class'],
    ['Mach-O fat', [0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2], 'Mach-O universale'],
    ['Mach-O 64', [0xcf, 0xfa, 0xed, 0xfe], 'Mach-O 64 bit'],
  ];
  for (const [label, head, name] of cases) {
    it(`riconosce ${label}`, () => {
      expect(detectType(withTail(head))?.name).toBe(name);
    });
  }

  it('BMP richiede i campi riservati a zero', () => {
    expect(detectType(withTail(A('BM')))?.name).toBe('BMP');
    expect(detectType(withTail([...A('BM'), 0, 0, 0, 0, 1]))).toBeNull();
  });

  it('formati con offset: TAR e ISO 9660', () => {
    const tar = new Uint8Array(512);
    tar.set(A('ustar'), 257);
    expect(detectType(tar)?.name).toBe('TAR');
    const iso = new Uint8Array(0x8100);
    iso.set(A('CD001'), 0x8001);
    expect(detectType(iso)?.name).toBe('ISO 9660');
    expect(detectType(new Uint8Array(100))).toBeNull();
  });

  it('file vuoti, troppo corti o sconosciuti', () => {
    expect(detectType(new Uint8Array(0))).toBeNull();
    expect(detectType(bytes(0x89, 0x50))).toBeNull();
    expect(detectTypes(text('zzzzzzzz'))).toEqual([]);
  });
});

describe('interpretazione dei byte', () => {
  const get = (r: ReturnType<typeof interpret>, id: string) => r.find((x) => x.id === id)?.value;

  it('interi in little e big endian', () => {
    const r = interpret(bytes(0x78, 0x56, 0x34, 0x12, 0xff, 0xff, 0xff, 0xff), 0, 4);
    expect(get(r, 'u8')).toBe('120');
    expect(get(r, 'u16le')).toBe('22136');
    expect(get(r, 'u16be')).toBe('30806');
    expect(get(r, 'u32le')).toBe('305419896');
    expect(get(r, 'u32be')).toBe('2018915346');
    expect(get(interpret(bytes(0xff, 0xff, 0xff, 0xff), 0, 4), 'i32le')).toBe('-1');
    expect(get(interpret(bytes(0xff), 0, 1), 'i8')).toBe('-1');
    expect(get(interpret(bytes(0xff, 0xfe), 0, 2), 'i16be')).toBe('-2');
    expect(get(interpret(bytes(5), 0, 1), 'bin')).toBe('00000101');
  });

  it('interi a 64 bit senza perdere precisione', () => {
    const r = interpret(bytes(0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff), 0, 8);
    expect(get(r, 'u64le')).toBe('18446744073709551615');
    expect(get(interpret(bytes(0, 0, 0, 0, 0, 0, 0, 1), 0, 8), 'u64be')).toBe('1');
  });

  it('float a 32 e 64 bit', () => {
    expect(get(interpret(bytes(0x00, 0x00, 0x80, 0x3f), 0, 4), 'f32le')).toBe('1');
    expect(get(interpret(bytes(0x3f, 0x80, 0x00, 0x00), 0, 4), 'f32be')).toBe('1');
    expect(get(interpret(bytes(0x40, 0x09, 0x21, 0xfb, 0x54, 0x44, 0x2d, 0x18), 0, 8), 'f64be')).toBe('3.141592653589793');
    expect(get(interpret(bytes(0x7f, 0xc0, 0, 0), 0, 4), 'f32be')).toBe('NaN');
    expect(get(interpret(bytes(0xff, 0x80, 0, 0), 0, 4), 'f32be')).toBe('-Infinity');
  });

  it('byte insufficienti danno null; la stringa usa la selezione', () => {
    const r = interpret(bytes(0x41, 0x42, 0x43), 1, 2);
    expect(get(r, 'u8')).toBe('66');
    expect(get(r, 'u16le')).toBe(String(0x4342));
    expect(get(r, 'u32le')).toBeNull();
    expect(get(r, 'f64le')).toBeNull();
    expect(get(r, 'utf8')).toBe('BC');
    expect(get(r, 'ascii')).toBe('BC');
  });

  it('stringa UTF-8 con caratteri di controllo e oltre la fine', () => {
    expect(get(interpret(text('è\nx'), 0, 10), 'utf8')).toBe('è·x');
    const past = interpret(bytes(1), 1, 1);
    expect(get(past, 'u8')).toBeNull();
    expect(get(past, 'utf8')).toBeNull();
  });

  it('rangeHex ordina gli estremi e limita la lunghezza', () => {
    const d = bytes(0, 1, 0xab, 3);
    expect(rangeHex(d, 2, 1)).toBe('01 AB');
    expect(rangeHex(d, 0, 99, false)).toBe('00 01 ab 03');
    expect(rangeHex(new Uint8Array(100), 0, 99, true, 3)).toBe('00 00 00');
  });
});

describe('correzioni di revisione', () => {
  it('«ignora maiuscole» non tocca la ricerca esadecimale', () => {
    expect(foldsCase('hex', true)).toBe(false);
    expect(foldsCase('text', true)).toBe(true);
  });

  it('trova subito la sequenza all\'offset selezionato, e la salta se è già il risultato', () => {
    const d = text('abXabXab');
    const p = text('ab');
    const next = (sel: number, len: number, back: boolean) => findNext(d, p, searchFrom(d, p, sel, len, back), back);
    expect(next(0, 1, false)).toEqual({ index: 0, wrapped: false });
    expect(next(0, 2, false)).toEqual({ index: 3, wrapped: false });
    expect(next(3, 1, true)).toEqual({ index: 3, wrapped: false });
    expect(next(3, 2, true)).toEqual({ index: 0, wrapped: false });
    expect(next(-1, 0, false)).toEqual({ index: 0, wrapped: false });
  });

  it('nomi dei formati anche in inglese', () => {
    for (const s of SIGNATURES) {
      expect(typeName(s, 'en')).not.toMatch(/\b(con|anche|vuoto|eseguibile|Collegamento|Testo|compresso|universale)\b/);
    }
  });

  it('riconosce AVIF con marca principale mif1, MP3 MPEG-2 e distingue Java da Mach-O', () => {
    const avif = withTail([0, 0, 0, 0x1c, ...A('ftypmif1'), 0, 0, 0, 0, ...A('mif1avifmiaf')]);
    expect(detectType(avif)?.name).toBe('AVIF');
    expect(detectType(withTail([0xff, 0xf3, 0x90]))?.ext).toBe('mp3');
    expect(detectTypes(withTail([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 52])).map((s) => s.name)).toEqual(['Java class']);
  });

  it('decimali con la virgola in italiano', () => {
    expect(localFloat('1.5e+30', 'it')).toBe('1,5e+30');
    expect(localFloat('1.5', 'en')).toBe('1.5');
  });
});
