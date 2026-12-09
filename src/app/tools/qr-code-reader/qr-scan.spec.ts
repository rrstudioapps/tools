// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { prepareZXingModule as prepareWriter, writeBarcode } from 'zxing-wasm/writer';
import { encodeQr } from '../qr-code/qr-encoder';
import { WASM_PATH, decodePixels, fitSize, useWasmBinary } from './qr-scan';

/** Moduli (true = scuro) → pixel RGBA, `scale` pixel per modulo, quiet zone di `quiet` moduli; `invert` scambia scuro e chiaro. */
function render(modules: boolean[][], scale: number, quiet = 4, invert = false, minHeight = 0): { data: Uint8ClampedArray; width: number; height: number } {
  // i codici lineari hanno una sola riga di moduli: si allungano in verticale
  const rows = modules.length === 1 && minHeight ? Array.from({ length: minHeight }, () => modules[0]) : modules;
  const width = (rows[0].length + quiet * 2) * scale;
  const height = (rows.length + quiet * 2) * scale;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const mx = Math.floor(x / scale) - quiet;
      const my = Math.floor(y / scale) - quiet;
      const dark = mx >= 0 && my >= 0 && my < rows.length && mx < rows[0].length && rows[my][mx];
      const v = dark !== invert ? 0 : 255;
      const i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

/** Simbolo generato da zxing (scrittura) → matrice di moduli. */
async function symbol(text: string, format: string): Promise<boolean[][]> {
  const w = await writeBarcode(text, { format } as Parameters<typeof writeBarcode>[1]);
  if (w.error || !w.symbol) throw new Error(w.error || 'nessun simbolo');
  const { data, width, height } = w.symbol;
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => data[y * width + x] < 128));
}

beforeAll(() => {
  const wasm = (dir: string) => new Uint8Array(readFileSync(`node_modules/zxing-wasm/dist/${dir}/zxing_${dir}.wasm`)).buffer;
  useWasmBinary(wasm('reader'));
  prepareWriter({ overrides: { wasmBinary: wasm('writer') }, fireImmediately: true });
});

describe('decodePixels (zxing-wasm)', () => {
  it('il .wasm servito dal sito è quello del pacchetto', () => {
    expect(WASM_PATH).toBe('zxing/zxing_reader.wasm');
  });
  it('legge un QR generato dallo strumento QR', async () => {
    const { data, width, height } = render(encodeQr('https://example.com/ciao', { ecl: 'M' }).modules, 4);
    const r = await decodePixels(data, width, height);
    expect(r?.text).toBe('https://example.com/ciao');
    expect(r?.format).toBe('QRCode');
    expect(r?.formatLabel).toBe('QR Code');
    expect(r?.corners.length).toBe(4);
  });
  it('legge testo con accenti e simboli', async () => {
    const t = 'Perché è così? 100% €';
    const { data, width, height } = render(encodeQr(t, { ecl: 'M' }).modules, 5);
    expect((await decodePixels(data, width, height))?.text).toBe(t);
  });
  it('legge un QR invertito (chiaro su scuro)', async () => {
    const { data, width, height } = render(encodeQr('WIFI:T:WPA;S:Casa;P:x;;', { ecl: 'M' }).modules, 4, 4, true);
    expect((await decodePixels(data, width, height))?.text).toBe('WIFI:T:WPA;S:Casa;P:x;;');
  });
  it('legge un Data Matrix', async () => {
    const t = 'Spedizione 12345|Via Roma 1|00100 ROMA';
    const { data, width, height } = render(await symbol(t, 'DataMatrix'), 6, 2);
    const r = await decodePixels(data, width, height);
    expect(r?.text).toBe(t);
    expect(r?.formatLabel).toBe('Data Matrix');
  });
  it('legge un EAN-13 (con la cifra di controllo)', async () => {
    const { data, width, height } = render(await symbol('400638133393', 'EAN13'), 3, 10, false, 30);
    const r = await decodePixels(data, width, height);
    expect(r?.text).toBe('4006381333931');
    expect(r?.formatLabel).toBe('EAN-13');
  });
  it('legge Code 128, Aztec e PDF417', async () => {
    for (const [format, label] of [['Code128', 'Code 128'], ['Aztec', 'Aztec'], ['PDF417', 'PDF417']]) {
      const m = await symbol('ABC-123 test', format);
      const { data, width, height } = render(m, 3, 10, false, 30);
      const r = await decodePixels(data, width, height);
      expect(r?.text, format).toBe('ABC-123 test');
      expect(r?.formatLabel, format).toBe(label);
    }
  });
  it('immagine bianca o troppo piccola: nessun risultato', async () => {
    const white = new Uint8ClampedArray(100 * 100 * 4).fill(255);
    expect(await decodePixels(white, 100, 100)).toBeNull();
    expect(await decodePixels(new Uint8ClampedArray(4), 1, 1)).toBeNull();
    expect(await decodePixels(new Uint8ClampedArray(10), 100, 100)).toBeNull();
  });
});

describe('fitSize', () => {
  it('riduce in proporzione e non ingrandisce', () => {
    expect(fitSize(4000, 2000, 1000)).toEqual({ width: 1000, height: 500 });
    expect(fitSize(800, 600, 1000)).toEqual({ width: 800, height: 600 });
    expect(fitSize(1, 5000, 100)).toEqual({ width: 1, height: 100 });
  });
});
