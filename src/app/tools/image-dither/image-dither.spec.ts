// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { GAMEBOY, LIMITS, MAX_WORK_PIXELS, WEB_SAFE, bayerMatrix, clampNumber, dither, medianCut, outputName, paletteFor, toHex, workSize, type Algorithm, type PaletteId } from './image-dither';

const image = (colors: [number, number, number, number?][]) => new Uint8ClampedArray(colors.flatMap(([r, g, b, a]) => [r, g, b, a ?? 255]));
const flat = (v: number, n: number) => image(Array.from({ length: n }, () => [v, v, v]));
const run = (data: Uint8ClampedArray, w: number, h: number, a: Algorithm, p: PaletteId = 'bw') => dither(data, w, h, a, p, paletteFor(p, data, 4));
const reds = (out: Uint8ClampedArray) => Array.from(out).filter((_, i) => i % 4 === 0);

describe('image-dither', () => {
  it('matrici di Bayer note', () => {
    expect(bayerMatrix(2)).toEqual([
      [0, 2],
      [3, 1],
    ]);
    expect(bayerMatrix(4)).toEqual([
      [0, 8, 2, 10],
      [12, 4, 14, 6],
      [3, 11, 1, 9],
      [15, 7, 13, 5],
    ]);
    expect(new Set(bayerMatrix(8).flat()).size).toBe(64);
  });

  it('Floyd-Steinberg distribuisce 7/16 a destra', () => {
    // 100 → nero, errore 100; il vicino diventa 100 + 100·7/16 = 143,75 → bianco
    expect(reds(run(flat(100, 2), 2, 1, 'floyd'))).toEqual([0, 255]);
  });

  it('Atkinson distribuisce solo 1/8 a destra', () => {
    // 100 + 100/8 = 112,5 → resta nero
    expect(reds(run(flat(100, 2), 2, 1, 'atkinson'))).toEqual([0, 0]);
  });

  it('il grigio medio diventa metà bianco e metà nero', () => {
    for (const a of ['floyd', 'bayer2', 'bayer4', 'bayer8'] as const) {
      const white = reds(run(flat(128, 256), 16, 16, a)).filter((v) => v === 255).length;
      expect(Math.abs(white - 128)).toBeLessThanOrEqual(8);
    }
  });

  it('nero e bianco restano tali con ogni algoritmo', () => {
    for (const a of ['floyd', 'atkinson', 'bayer4', 'none'] as const) {
      expect(reds(run(flat(0, 16), 4, 4, a)).every((v) => v === 0)).toBe(true);
      expect(reds(run(flat(255, 16), 4, 4, a)).every((v) => v === 255)).toBe(true);
    }
  });

  it('Game Boy mappa la luminosità sui quattro verdi', () => {
    const out = run(image([[0, 0, 0], [90, 90, 90], [170, 170, 170], [255, 255, 255]]), 4, 1, 'none', 'gameboy');
    expect([0, 1, 2, 3].map((i) => Array.from(out.slice(i * 4, i * 4 + 3)))).toEqual(GAMEBOY.map((c) => [...c]));
    expect(toHex(GAMEBOY[0])).toBe('#0f380f');
  });

  it('tavolozza web: 216 colori e scelta del più vicino', () => {
    expect(WEB_SAFE).toHaveLength(216);
    expect(new Set(WEB_SAFE.map(toHex)).size).toBe(216);
    expect(Array.from(run(image([[250, 100, 30]]), 1, 1, 'none', 'web'))).toEqual([255, 102, 51, 255]);
  });

  it('taglio mediano', () => {
    const two = image([[255, 0, 0], [255, 0, 0], [255, 0, 0], [0, 0, 255]]);
    expect(medianCut(two, 8).map(toHex).sort()).toEqual(['#0000ff', '#ff0000']);
    expect(medianCut(flat(7, 10), 4)).toEqual([[7, 7, 7]]);
    expect(medianCut(image([[1, 2, 3, 0]]), 4)).toHaveLength(2);
  });

  it('i pixel trasparenti restano trasparenti', () => {
    const out = run(image([[200, 200, 200, 0], [200, 200, 200, 255]]), 2, 1, 'floyd');
    expect([out[3], out[7]]).toEqual([0, 255]);
  });

  it('misure di lavoro, limiti e nomi', () => {
    expect(workSize(800, 500, 4)).toEqual({ width: 200, height: 125 });
    expect(workSize(3, 1, 16)).toEqual({ width: 1, height: 1 });
    const big = workSize(8000, 5000, 1);
    expect(big.width * big.height).toBeLessThanOrEqual(MAX_WORK_PIXELS);
    expect(clampNumber('pixel', '99', 2)).toBe(LIMITS.pixel.max);
    expect(clampNumber('colors', '', 8)).toBe(8);
    expect(clampNumber('colors', 'abc', 8)).toBe(8);
    expect(outputName('foto.jpg', 'dithering')).toBe('foto-dithering.png');
    expect(outputName('.png', 'dithered')).toBe('image-dithered.png');
  });
});
