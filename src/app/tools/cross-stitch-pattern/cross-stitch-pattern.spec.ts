// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { LIMITS, SYMBOLS, boxDownscale, gridSize, inkFor, labToRgb, makePattern, rgbToLab, sizeCm, splitPages, toHex, type Rgb } from './cross-stitch-pattern';

const image = (colors: (Rgb | null)[]): Uint8ClampedArray => new Uint8ClampedArray(colors.flatMap((c) => (c ? [...c, 255] : [0, 0, 0, 0])));

describe('spazio Lab', () => {
  it('dà i valori noti per sRGB (D65)', () => {
    const known: [Rgb, number[]][] = [
      [[255, 0, 0], [53.24, 80.09, 67.2]],
      [[0, 255, 0], [87.73, -86.18, 83.18]],
      [[0, 0, 255], [32.3, 79.19, -107.86]],
      [[255, 255, 255], [100, 0, 0]],
      [[0, 0, 0], [0, 0, 0]],
    ];
    for (const [rgb, lab] of known) rgbToLab(rgb).forEach((v, i) => expect(v).toBeCloseTo(lab[i], 1));
  });

  it('torna al colore di partenza', () => {
    for (const c of [[12, 200, 99], [1, 1, 1], [128, 64, 250]] as Rgb[]) expect(labToRgb(rgbToLab(c))).toEqual(c);
    expect(toHex([0, 10, 255])).toBe('#000aff');
    expect(inkFor([255, 255, 0])).toBe('#000000');
    expect(inkFor([0, 0, 128])).toBe('#ffffff');
  });
});

describe('griglia e misure', () => {
  it('rispetta le proporzioni e il lato massimo', () => {
    expect(gridSize(400, 200, 100)).toEqual({ width: 100, height: 50, reduced: false });
    expect(gridSize(100, 1000, 100)).toEqual({ width: 30, height: 300, reduced: true });
    expect(gridSize(1000, 1, 100).height).toBe(1);
  });

  it('calcola la misura finita', () => {
    expect(sizeCm(140, 14)).toBeCloseTo(25.4, 6);
  });

  it('divide in pagine che coprono tutto senza sovrapporsi', () => {
    const pages = splitPages(120, 75);
    expect(pages).toHaveLength(6);
    expect(pages.reduce((n, p) => n + p.width * p.height, 0)).toBe(9000);
    expect(pages[5]).toEqual({ x: 100, y: 70, width: 20, height: 5 });
  });

  it('media i blocchi e lascia vuoti quelli trasparenti', () => {
    const src = image([[0, 0, 0], [200, 100, 0], null, null, [0, 0, 0], [200, 100, 0], null, [9, 9, 9]]);
    // immagine 4×2, campioni 2: due punti
    expect([...boxDownscale(src, 2, 1, 2)]).toEqual([100, 50, 0, 255, 0, 0, 0, 0]);
  });
});

describe('makePattern', () => {
  it('conta i punti, ordina per quantità e lascia vuoti i trasparenti', () => {
    const red: Rgb = [200, 0, 0];
    const blue: Rgb = [0, 0, 200];
    const p = makePattern(image([red, blue, blue, null, blue, red]), 3, 2, 8);
    expect(p.threads.map((t) => [t.hex, t.stitches, t.symbol])).toEqual([
      ['#0000c8', 3, SYMBOLS[0]],
      ['#c80000', 2, SYMBOLS[1]],
    ]);
    expect([...p.cells]).toEqual([1, 0, 0, -1, 0, 1]);
  });

  it('non supera il numero di colori chiesto e usa simboli distinti', () => {
    const pixels = image(Array.from({ length: 900 }, (_, i): Rgb => [(i * 7) % 256, (i * 3) % 256, i % 256]));
    for (const k of [2, 5, 40]) {
      const p = makePattern(pixels, 30, 30, k);
      expect(p.threads.length).toBeLessThanOrEqual(k);
      expect(p.threads.length).toBeGreaterThan(1);
      expect(p.threads.reduce((n, t) => n + t.stitches, 0)).toBe(900);
      expect(new Set(p.threads.map((t) => t.symbol)).size).toBe(p.threads.length);
    }
    expect(makePattern(pixels, 30, 30, 5)).toEqual(makePattern(pixels, 30, 30, 5));
  });

  it('regge un’immagine tutta trasparente', () => {
    expect(makePattern(image([null, null]), 2, 1, 4).threads).toEqual([]);
  });

  it('ha un simbolo diverso per ogni colore possibile', () => {
    expect(new Set(SYMBOLS).size).toBe(SYMBOLS.length);
    expect(SYMBOLS.length).toBe(LIMITS.colors[1]);
  });
});
