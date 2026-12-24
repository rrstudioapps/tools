// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_SETTINGS, PRESETS, applyDuotone, buildLut, clampSetting, hexToRgb, luma, outputName, toneCurve, type DuotoneSettings } from './duotone-image';

const bw: DuotoneSettings = { ...DEFAULT_SETTINGS, shadow: '#000000', highlight: '#ffffff' };
const at = (lut: Uint8ClampedArray, v: number) => [lut[v * 3], lut[v * 3 + 1], lut[v * 3 + 2]];

describe('luminanza Rec. 709', () => {
  it('valori dei coefficienti', () => {
    expect(luma(255, 255, 255)).toBe(255);
    expect(luma(255, 0, 0)).toBe(54);
    expect(luma(0, 255, 0)).toBe(182);
    expect(luma(0, 0, 255)).toBe(18);
  });
});

describe('mappa di gradiente', () => {
  it('nero e bianco lasciano il grigio invariato', () => {
    const lut = buildLut(bw);
    for (const v of [0, 1, 127, 128, 254, 255]) expect(at(lut, v)).toEqual([v, v, v]);
  });
  it('bicromia: gli estremi sono i due colori', () => {
    const lut = buildLut({ ...DEFAULT_SETTINGS, shadow: '#102030', highlight: '#f0e0d0' });
    expect(at(lut, 0)).toEqual([16, 32, 48]);
    expect(at(lut, 255)).toEqual([240, 224, 208]);
  });
  it('tricromia: il colore di mezzo sta nel punto scelto', () => {
    const lut = buildLut({ ...bw, mode: 'tri', mid: '#ff0000', midpoint: 20 });
    expect(at(lut, 51)).toEqual([255, 0, 0]);
    expect(at(lut, 0)).toEqual([0, 0, 0]);
    expect(at(lut, 255)).toEqual([255, 255, 255]);
  });
  it('inversione, luminosità e contrasto', () => {
    expect(at(buildLut({ ...bw, invert: true }), 0)).toEqual([255, 255, 255]);
    expect(toneCurve(100, { brightness: 100, contrast: 0, invert: false })).toBeCloseTo((100 + 127.5) / 255, 5);
    expect(toneCurve(100, { brightness: 0, contrast: 100, invert: false })).toBe(0);
    expect(toneCurve(200, { brightness: 0, contrast: 100, invert: false })).toBe(1);
    expect(toneCurve(10, { brightness: 0, contrast: -100, invert: false })).toBeCloseTo(128 / 255, 5);
  });
});

describe('pixel', () => {
  it('ricolora senza toccare la trasparenza', () => {
    const px = new Uint8ClampedArray([255, 0, 0, 77]);
    applyDuotone(px, bw);
    expect([...px]).toEqual([54, 54, 54, 77]);
  });
  it('intensità zero lascia l\'originale, a metà fa la media', () => {
    const px = new Uint8ClampedArray([200, 100, 0, 255]);
    applyDuotone(px, { ...bw, intensity: 0 });
    expect([...px]).toEqual([200, 100, 0, 255]);
    const half = new Uint8ClampedArray([255, 255, 255, 255]);
    applyDuotone(half, { ...bw, highlight: '#000000', intensity: 50 });
    expect(half[0]).toBe(128);
  });
});

describe('valori e nomi', () => {
  it('limiti e valori non validi', () => {
    expect(clampSetting('midpoint', 0, 50)).toBe(10);
    expect(clampSetting('contrast', '999', 0)).toBe(100);
    expect(clampSetting('brightness', '', 7)).toBe(7);
    expect(clampSetting('intensity', 'x', 80)).toBe(80);
    expect(hexToRgb('rosso')).toEqual([0, 0, 0]);
  });
  it('preset con colori distinti e id unici', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const p of PRESETS) expect(p.shadow).not.toBe(p.highlight);
  });
  it('nome del file', () => {
    expect(outputName('foto.JPG', 'bicromia', 'jpeg')).toBe('foto-bicromia.jpg');
    expect(outputName('', 'duotone', 'webp')).toBe('image-duotone.webp');
  });
});
