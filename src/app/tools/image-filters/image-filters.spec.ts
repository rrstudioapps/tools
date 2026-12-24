// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULT_SETTINGS,
  FILTER_KEYS,
  applyFilters,
  blurRadius,
  boxBlur,
  clampSetting,
  flattenWhite,
  grayscaleMatrix,
  isNeutral,
  saturateMatrix,
  sepiaMatrix,
  vignetteFactor,
  type FilterSettings,
} from './image-filters';

const px = (...v: number[]): Uint8ClampedArray => new Uint8ClampedArray(v);
const run = (d: Uint8ClampedArray, s: Partial<FilterSettings>, w = d.length / 4, h = 1): number[] => {
  applyFilters(d, w, h, { ...DEFAULT_SETTINGS, ...s });
  return [...d];
};

describe('image-filters', () => {
  it('senza filtri non cambia nulla', () => {
    expect(run(px(10, 20, 30, 40, 200, 100, 0, 255), {})).toEqual([10, 20, 30, 40, 200, 100, 0, 255]);
    expect(isNeutral(DEFAULT_SETTINGS)).toBe(true);
    expect(isNeutral({ ...DEFAULT_SETTINGS, sepia: 1 })).toBe(false);
  });

  it('matrici della specifica W3C agli estremi', () => {
    const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    saturateMatrix(1).forEach((v, i) => expect(v).toBeCloseTo(identity[i]));
    grayscaleMatrix(0).forEach((v, i) => expect(v).toBeCloseTo(identity[i]));
    sepiaMatrix(0).forEach((v, i) => expect(v).toBeCloseTo(identity[i]));
    expect(sepiaMatrix(1).map((v) => +v.toFixed(3))).toEqual([0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131]);
    expect(grayscaleMatrix(1).map((v) => +v.toFixed(4))).toEqual([0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722]);
  });

  it('bianco e nero usa i pesi di luminanza e lascia l’alfa', () => {
    // 0,2126 × 255 = 54,2
    expect(run(px(255, 0, 0, 128), { grayscale: 100 })).toEqual([54, 54, 54, 128]);
  });

  it('seppia sul bianco satura a 255 e ingiallisce', () => {
    // 0,272 + 0,534 + 0,131 = 0,937 → 238,9
    expect(run(px(255, 255, 255, 255), { sepia: 100 })).toEqual([255, 255, 239, 255]);
  });

  it('saturazione -100 rende grigio', () => {
    const [r, g, b] = run(px(0, 255, 0, 255), { saturation: -100 });
    expect(r).toBe(g);
    expect(g).toBe(b);
  });

  it('luminosità e contrasto agli estremi', () => {
    expect(run(px(100, 200, 30, 255), { brightness: -100 })).toEqual([0, 0, 0, 255]);
    expect(run(px(100, 200, 30, 255), { brightness: 100 })).toEqual([200, 255, 60, 255]);
    expect(run(px(0, 255, 90, 255), { contrast: -100 })).toEqual([128, 128, 128, 255]);
    expect(run(px(100, 150, 128, 255), { contrast: 100 })).toEqual([72, 172, 128, 255]);
  });

  it('la sfocatura lascia un’immagine uniforme com’è e spande un punto', () => {
    const flat = new Uint8ClampedArray(5 * 5 * 4).fill(100);
    expect([...boxBlur(flat, 5, 5, 2)]).toEqual([...flat]);
    const dot = px(0, 0, 0, 255, 90, 90, 90, 255, 0, 0, 0, 255);
    expect([...boxBlur(dot, 3, 1, 1, 1)].filter((_, i) => i % 4 === 0)).toEqual([30, 30, 30]);
  });

  it('la sfocatura non scurisce i bordi accanto ai pixel trasparenti', () => {
    const out = boxBlur(px(255, 0, 0, 255, 0, 0, 0, 0), 2, 1, 1, 1);
    expect([out[0], out[4]]).toEqual([255, 255]);
    expect(out[3]).toBeLessThan(255);
    expect(out[7]).toBeGreaterThan(0);
  });

  it('raggio di sfocatura proporzionale al lato corto', () => {
    expect(blurRadius(0, 4000, 3000)).toBe(0);
    expect(blurRadius(100, 4000, 3000)).toBe(90);
    expect(blurRadius(100, 800, 600)).toBe(18);
    expect(blurRadius(1, 10, 10)).toBe(1);
  });

  it('la nitidezza aumenta lo stacco fra due toni', () => {
    const out = run(px(100, 100, 100, 255, 100, 100, 100, 255, 150, 150, 150, 255, 150, 150, 150, 255), { sharpen: 100 });
    expect(out[4]).toBeLessThan(100);
    expect(out[8]).toBeGreaterThan(150);
    expect(out[0]).toBe(100);
  });

  it('la vignettatura scurisce gli angoli e non il centro', () => {
    expect(vignetteFactor(0, 100)).toBe(1);
    expect(vignetteFactor(1, 100)).toBe(0);
    expect(vignetteFactor(1, 50)).toBeCloseTo(0.5);
    const out = run(new Uint8ClampedArray(9 * 9 * 4).fill(200), { vignette: 100 }, 9, 9);
    expect(out[40 * 4]).toBe(200);
    expect(out[0]).toBeLessThan(50);
  });

  it('composizione sul bianco', () => {
    const d = px(0, 0, 0, 0, 0, 0, 0, 51);
    flattenWhite(d);
    expect([...d]).toEqual([255, 255, 255, 255, 204, 204, 204, 255]);
  });

  it('limiti dei cursori e valori non validi', () => {
    expect(clampSetting('brightness', '250')).toBe(100);
    expect(clampSetting('sepia', -5)).toBe(0);
    expect(clampSetting('contrast', '12.6')).toBe(13);
    expect(clampSetting('blur', '', 7)).toBe(7);
    expect(clampSetting('blur', 'abc')).toBe(0);
    expect(FILTER_KEYS).toHaveLength(8);
  });

  it('rifiuta dimensioni incoerenti', () => {
    expect(() => applyFilters(px(0, 0, 0, 0), 2, 2, DEFAULT_SETTINGS)).toThrow(RangeError);
  });
});
