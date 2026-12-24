// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { GIF_TRAILER, DEFAULTS, checkSettings, gifFrame, gifHeader, medianCut, quantize, suggestSize, toCentiseconds } from './gif-maker';

/** Decodificatore GIF scritto per il test: intestazione, ripetizioni, ritardi e pixel RGB di ogni fotogramma. */
function decode(b: Uint8Array) {
  let at = 0;
  const byte = () => {
    if (at >= b.length) throw new Error('file troncato');
    return b[at++];
  };
  const word = () => byte() | (byte() << 8);
  const text = (n: number) => String.fromCharCode(...Array.from({ length: n }, byte));
  const blocks = () => {
    const out: number[] = [];
    for (let n = byte(); n; n = byte()) for (let i = 0; i < n; i++) out.push(byte());
    return out;
  };

  const signature = text(6);
  const width = word();
  const height = word();
  const packed = byte();
  at += 2;
  expect(packed & 0x80).toBe(0);
  let loop: number | null = null;
  let delay = 0;
  const frames: { delay: number; colors: number; pixels: number[][] }[] = [];
  for (let block = byte(); block !== 0x3b; block = byte()) {
    if (block === 0x21) {
      const label = byte();
      if (label === 0xf9) {
        const d = blocks();
        delay = d[1] | (d[2] << 8);
      } else {
        const app = text(byte());
        const d = blocks();
        if (app === 'NETSCAPE2.0') loop = d[1] | (d[2] << 8);
      }
      continue;
    }
    expect(block).toBe(0x2c);
    expect([word(), word(), word(), word()]).toEqual([0, 0, width, height]);
    const flags = byte();
    const colors = 2 << (flags & 7);
    const table = Array.from({ length: colors }, () => [byte(), byte(), byte()]);
    const min = byte();
    const indices = lzwDecode(blocks(), min);
    expect(indices).toHaveLength(width * height);
    frames.push({ delay, colors, pixels: indices.map((i) => table[i]) });
  }
  expect(at).toBe(b.length);
  return { signature, width, height, loop, frames };
}

function lzwDecode(data: number[], min: number): number[] {
  const clear = 1 << min;
  let size = min + 1;
  let table: number[][] = [];
  const reset = () => {
    table = Array.from({ length: clear + 2 }, (_, i) => [i]);
    size = min + 1;
  };
  reset();
  let buffer = 0;
  let bits = 0;
  let at = 0;
  let prev: number[] | null = null;
  const out: number[] = [];
  for (;;) {
    while (bits < size) {
      if (at >= data.length) throw new Error('manca EOI');
      buffer |= data[at++] << bits;
      bits += 8;
    }
    const code = buffer & ((1 << size) - 1);
    buffer >>>= size;
    bits -= size;
    if (code === clear) {
      reset();
      prev = null;
      continue;
    }
    if (code === clear + 1) return out;
    if (code > table.length || (code === table.length && !prev)) throw new Error('codice ' + code);
    const entry: number[] = code < table.length ? table[code] : [...prev!, prev![0]];
    for (const v of entry) out.push(v);
    if (prev && table.length < 4096) {
      table.push([...prev, entry[0]]);
      if (table.length === 1 << size && size < 12) size++;
    }
    prev = entry;
  }
}

const rgba = (pixels: number[][]) => Uint8Array.from(pixels.flatMap((p) => [...p, 255]));
const rgbOf = (data: Uint8Array) => Array.from({ length: data.length / 4 }, (_, i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
/** Rumore ripetibile (generatore congruenziale). */
const noise = (length: number, palette: number[][]) => {
  let seed = 7;
  return Array.from({ length }, () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return palette[(seed >>> 16) % palette.length];
  });
};
const join = (parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => Array.from(p)));
const build = (frames: Uint8Array[], w: number, h: number, plays: number, delays: number[], colors = 256, dither = false) =>
  join([gifHeader(w, h, plays), ...frames.map((f, i) => gifFrame(quantize(f, w, h, colors, dither), w, h, delays[i])), GIF_TRAILER]);

describe('GIF riletta da un decodificatore', () => {
  const red = [255, 0, 0];
  const blue = [0, 0, 255];

  it('intestazione, ritardi, NETSCAPE2.0 e pixel', () => {
    const a = [red, red, blue, blue, red, blue];
    const b = [blue, blue, red, red, blue, red];
    const gif = decode(build([rgba(a), rgba(b)], 3, 2, 0, [50, 7]));
    expect(gif.signature).toBe('GIF89a');
    expect([gif.width, gif.height, gif.loop]).toEqual([3, 2, 0]);
    expect(gif.frames.map((f) => f.delay)).toEqual([50, 7]);
    expect(gif.frames[0].pixels).toEqual(a);
    expect(gif.frames[1].pixels).toEqual(b);
  });

  it('ripetizioni: una volta sola senza blocco, altrimenti volte meno una', () => {
    const f = [rgba([red])];
    expect(decode(build(f, 1, 1, 1, [10])).loop).toBeNull();
    expect(decode(build(f, 1, 1, 5, [10])).loop).toBe(4);
  });

  it('immagini grandi e rumorose: la larghezza dei codici cresce e il dizionario si azzera', () => {
    const grey = Array.from({ length: 256 }, (_, i) => [i, i, i]);
    for (const palette of [grey, [red, blue], grey.slice(0, 5)]) {
      const pixels = noise(200 * 150, palette);
      expect(decode(build([rgba(pixels)], 200, 150, 0, [10])).frames[0].pixels).toEqual(pixels);
    }
  });

  it('ogni lunghezza vicina ai cambi di larghezza del codice finisce bene', () => {
    for (let n = 1; n <= 700; n++) {
      const pixels = noise(n, [red, blue, [0, 255, 0], [1, 2, 3]]);
      expect(decode(build([rgba(pixels)], n, 1, 0, [10])).frames[0].pixels).toEqual(pixels);
    }
  });
});

describe('quantizzazione', () => {
  const gradient = rgbOf(rgba(Array.from({ length: 64 * 64 }, (_, i) => [(i % 64) * 4, Math.floor(i / 64) * 4, 128])));

  it('rispetta il numero massimo di colori e resta vicina all\'originale', () => {
    const data = rgba(gradient);
    expect(medianCut(data, 16).length).toBe(48);
    for (const dither of [false, true]) {
      const q = quantize(data, 64, 64, 64, dither);
      expect(q.palette.length / 3).toBeLessThanOrEqual(64);
      const error = gradient.reduce((t, p, i) => t + p.reduce((s, v, c) => s + Math.abs(v - q.palette[q.indices[i] * 3 + c]), 0), 0);
      expect(error / gradient.length / 3).toBeLessThan(dither ? 24 : 16);
    }
  });

  it('il dithering conserva la media di un grigio che la tavolozza non ha', () => {
    const pixels = [...Array(200).fill([0, 0, 0]), ...Array(200).fill([255, 255, 255]), ...Array(10_000).fill([128, 128, 128])];
    const q = quantize(rgba(pixels), 100, pixels.length / 100, 2, true);
    const tail = Array.from(q.indices.slice(400), (i) => q.palette[i * 3]);
    expect(Math.abs(tail.reduce((a, b) => a + b, 0) / tail.length - 128)).toBeLessThan(8);
  });
});

describe('impostazioni', () => {
  it('controlla limiti e pixel totali', () => {
    expect(checkSettings(DEFAULTS, [null, 100])).toBeNull();
    expect(checkSettings({ ...DEFAULTS, delayMs: 10 }, [null])).toBe('delay');
    expect(checkSettings(DEFAULTS, [null, 70_000])).toBe('delay');
    expect(checkSettings({ ...DEFAULTS, plays: -1 }, [null])).toBe('plays');
    expect(checkSettings({ ...DEFAULTS, width: 1281 }, [null])).toBe('size');
    expect(checkSettings({ ...DEFAULTS, height: NaN }, [null])).toBe('size');
    expect(checkSettings({ ...DEFAULTS, colors: 1 }, [null])).toBe('colors');
    expect(checkSettings({ ...DEFAULTS, width: 1280, height: 1280 }, Array(40).fill(null))).toBe('pixels');
  });
  it('misure proposte e durata in centesimi', () => {
    expect(suggestSize(4000, 3000)).toEqual({ width: 480, height: 360 });
    expect(suggestSize(100, 8)).toEqual({ width: 100, height: 16 });
    expect(toCentiseconds(500)).toBe(50);
    expect(toCentiseconds(5)).toBe(2);
  });
});
