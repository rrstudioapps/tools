// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  GifDecodeError, MAX_SHEET_SIDE, baseName, decodeGif, frameName, interlaceRows, pickFrames, sheetLayout, startTimes, timingsCsv,
} from './gif-frame-extractor';

const hex = (s: string) => Uint8Array.from(s.split(' '), (b) => parseInt(b, 16));

/** Esempio 10×10 di «What's in a GIF» (M. Flickinger), analisi byte per byte della specifica GIF89a. */
const SAMPLE = hex(
  '47 49 46 38 39 61 0A 00 0A 00 91 00 00 FF FF FF FF 00 00 00 00 FF 00 00 00 21 F9 04 00 00 00 00 00 2C 00 00 00 00 0A 00 0A 00 00 ' +
    '02 16 8C 2D 99 87 2A 1C DC 33 A0 02 75 EC 95 FA A8 DE 60 8C 04 91 4C 01 00 3B',
);
const SAMPLE_PIXELS = [
  '1111122222', '1111122222', '1111122222', '1110000222', '1110000222', '2220000111', '2220000111', '2222211111', '2222211111', '2222211111',
].join('');

/** LZW senza compressione: un codice di azzeramento prima di ogni pixel (codici da 3 bit). */
function lzw(indices: number[]): number[] {
  const codes = [...indices.flatMap((i) => [4, i]), 5];
  const out: number[] = [];
  let bits = 0;
  let n = 0;
  for (const c of codes) {
    bits |= c << n;
    n += 3;
    while (n >= 8) {
      out.push(bits & 255);
      bits >>= 8;
      n -= 8;
    }
  }
  if (n) out.push(bits);
  return [2, out.length, ...out, 0];
}

interface F {
  px: number[];
  x?: number;
  y?: number;
  w: number;
  h: number;
  disposal?: number;
  delay?: number;
  transparent?: number;
  interlaced?: boolean;
}
const le = (v: number) => [v & 255, v >> 8];
/** Tavolozza: 0 nero, 1 rosso, 2 verde, 3 blu. */
function gif(w: number, h: number, frames: F[], loop?: number): Uint8Array {
  const out = [...'GIF89a'].map((c) => c.charCodeAt(0));
  out.push(...le(w), ...le(h), 0x81, 0, 0, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255);
  if (loop !== undefined) out.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, ...le(loop), 0);
  for (const f of frames) {
    out.push(0x21, 0xf9, 4, ((f.disposal ?? 0) << 2) | (f.transparent === undefined ? 0 : 1), ...le(f.delay ?? 0), f.transparent ?? 0, 0);
    out.push(0x2c, ...le(f.x ?? 0), ...le(f.y ?? 0), ...le(f.w), ...le(f.h), f.interlaced ? 0x40 : 0, ...lzw(f.px));
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}
/** Una lettera per pixel: k, r, g, b oppure «.» trasparente. */
const letters = (rgba: Uint8ClampedArray) => {
  let s = '';
  for (let i = 0; i < rgba.length; i += 4) s += rgba[i + 3] === 0 ? '.' : rgba[i] ? 'r' : rgba[i + 1] ? 'g' : rgba[i + 2] ? 'b' : 'k';
  return s;
};

describe('gif-frame-extractor', () => {
  it('decodifica il vettore di esempio della specifica', () => {
    const g = decodeGif(SAMPLE);
    expect([g.width, g.height, g.frames.length, g.loop, g.truncated]).toEqual([10, 10, 1, null, null]);
    const colors = ['255,255,255', '255,0,0', '0,0,255', '0,0,0'];
    const rgba = g.frames[0].rgba;
    const pixels = Array.from({ length: 100 }, (_, i) => colors.indexOf(rgba.subarray(i * 4, i * 4 + 3).join(','))).join('');
    expect(pixels).toBe(SAMPLE_PIXELS);
  });

  it('disposal 1 accumula, 2 svuota l’area, 3 ripristina', () => {
    const g = decodeGif(
      gif(3, 1, [
        { px: [1, 1, 1], w: 3, h: 1, disposal: 1, delay: 10 },
        { px: [2], w: 1, h: 1, disposal: 2 },
        { px: [3], x: 1, w: 1, h: 1, disposal: 3 },
        { px: [0], x: 2, w: 1, h: 1 },
      ]),
    );
    expect(g.frames.map((f) => letters(f.rgba))).toEqual(['rrr', 'grr', '.br', '.rk']);
    expect(g.frames.map((f) => f.delayMs)).toEqual([100, 0, 0, 0]);
  });

  it('l’indice trasparente lascia vedere il fotogramma precedente', () => {
    const g = decodeGif(gif(2, 1, [{ px: [1, 1], w: 2, h: 1 }, { px: [0, 2], w: 2, h: 1, transparent: 0 }], 0));
    expect(letters(g.frames[1].rgba)).toBe('rg');
    expect(g.loop).toBe(0);
  });

  it('interlacciamento nelle quattro passate', () => {
    expect(interlaceRows(10)).toEqual([0, 8, 4, 2, 6, 1, 3, 5, 7, 9]);
    // righe lette nell'ordine 0, 4, 2, 1, 3
    const g = decodeGif(gif(1, 5, [{ px: [1, 2, 3, 0, 0], w: 1, h: 5, interlaced: true }], 3));
    expect(letters(g.frames[0].rgba)).toBe('rkbkg');
    expect(g.frames[0].interlaced).toBe(true);
    expect(g.loop).toBe(3);
  });

  it('ritaglia i fotogrammi che escono dallo schermo', () => {
    const g = decodeGif(gif(2, 1, [{ px: [1, 2, 3], x: 1, w: 3, h: 1 }]));
    expect(letters(g.frames[0].rgba)).toBe('.r');
  });

  it('tiene i fotogrammi letti da un file tagliato', () => {
    const full = gif(2, 1, [{ px: [1, 1], w: 2, h: 1 }, { px: [2, 2], w: 2, h: 1 }]);
    const g = decodeGif(full.subarray(0, full.length - 5));
    expect(g.truncated).toBe('data');
    expect(letters(g.frames[0].rgba)).toBe('rr');
    expect(decodeGif(full.subarray(0, full.length - 1)).truncated).toBe('data');
  });

  it('errori: non è una GIF, senza fotogrammi, troppo grande', () => {
    const code = (b: Uint8Array) => {
      try {
        decodeGif(b);
      } catch (e) {
        return (e as GifDecodeError).code;
      }
      return null;
    };
    expect(code(hex('89 50 4E 47 0D 0A'))).toBe('signature');
    expect(code(gif(2, 2, []))).toBe('empty');
    expect(code(gif(60000, 60000, [{ px: [1], w: 1, h: 1 }]))).toBe('tooBig');
  });

  it('tempi, scelta ogni N, nomi e CSV', () => {
    expect(startTimes([100, 40, 0])).toEqual([0, 100, 140]);
    expect(pickFrames(7, 3)).toEqual([0, 3, 6]);
    expect(pickFrames(7, 0)).toEqual([]);
    expect(frameName('a', 4, 12)).toBe('a-005.png');
    expect(frameName('a', 0, 1500)).toBe('a-0001.png');
    expect(baseName('ciao.GIF', 'x')).toBe('ciao');
    expect(baseName('.gif', 'x')).toBe('x');
    expect(timingsCsv([100, 50], ['n', 's', 'd'], ';')).toBe('n;s;d\r\n1;0;100\r\n2;100;50\r\n');
  });

  it('foglio unico: celle, colonne in eccesso e limiti', () => {
    const s = sheetLayout(5, 10, 20, 3, 2);
    expect(typeof s === 'string' ? s : [s.width, s.height, s.cells[4]]).toEqual([34, 42, { x: 12, y: 22 }]);
    expect(sheetLayout(2, 10, 10, 8, 0)).toMatchObject({ width: 20, height: 10, cols: 2 });
    expect(sheetLayout(2, 10, 10, 0, 0)).toBe('settings');
    expect(sheetLayout(2, 10, 10, 2, -1)).toBe('settings');
    expect(sheetLayout(2, MAX_SHEET_SIDE, 10, 2, 0)).toBe('size');
  });
});
