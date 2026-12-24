// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ceil, doorsWidth, openingsArea, paint, parseCents, skirting, tiles, wallpaper, type Opening } from './paint-tile-calculator';

const room = { length: 4, width: 3, height: 2.7 };
const openings: Opening[] = [
  { width: 0.9, height: 2.1, count: 1, door: true },
  { width: 1.2, height: 1.4, count: 2, door: false },
];

describe('pittura', () => {
  it('toglie le aperture e aggiunge il soffitto', () => {
    expect(openingsArea(openings)).toBeCloseTo(5.25, 9);
    const walls = paint(room, openings, false, 2, 10, 2.5)!;
    expect(walls.area).toBeCloseTo(32.55, 9);
    expect(walls.liters).toBeCloseTo(6.51, 9);
    expect(walls.cans).toBe(3);
    expect(paint(room, openings, true, 2, 10, 2.5)!.area).toBeCloseTo(44.55, 9);
  });
  it('non aggiunge un barattolo per il rumore della virgola mobile', () => {
    expect(ceil(0.1 * 3 * 10)).toBe(3);
    expect(paint({ length: 2.5, width: 2.5, height: 1 }, [], false, 1, 10, 1)!.cans).toBe(1);
  });
  it('aperture più grandi delle pareti', () => {
    expect(paint(room, [{ width: 20, height: 3, count: 1, door: false }], true, 1, 10, 1)).toBeNull();
  });
});

describe('piastrelle', () => {
  const base = { areaM2: 12, widthCm: 30, heightCm: 30, jointMm: 0, thicknessMm: 8, wastePct: 0, perBox: 11 };
  it('conta piastrelle e scatole', () => {
    expect(tiles(base)).toEqual({ tiles: 134, boxes: 13, spare: 9, groutKg: 0 });
    expect(tiles({ ...base, wastePct: 10 }).tiles).toBe(147);
  });
  it('la fuga riduce il numero e chiede stucco', () => {
    const r = tiles({ ...base, jointMm: 3 });
    expect(r.tiles).toBe(131);
    // (300+300)/(300×300) × 8 × 3 × 1,6 = 0,256 kg/m²
    expect(r.groutKg).toBeCloseTo(3.072, 9);
  });
});

describe('prezzo', () => {
  it('legge i centesimi', () => {
    expect(parseCents('12,5')).toBe(1250);
    expect(parseCents('19.99')).toBe(1999);
    expect(parseCents('7')).toBe(700);
    expect(parseCents('1,234')).toBeNull();
    expect(parseCents('-3')).toBeNull();
    expect(parseCents('')).toBeNull();
  });
});

describe('carta da parati', () => {
  const base = { perimeterM: 14, heightM: 2.7, rollWidthCm: 53, rollLengthM: 10.05, repeatCm: 0, trimCm: 10 };
  it('conta teli e rotoli', () => {
    expect(wallpaper(base)).toEqual({ stripCm: 280, strips: 27, stripsPerRoll: 3, rolls: 9 });
  });
  it('allunga il telo al multiplo del rapporto', () => {
    expect(wallpaper({ ...base, repeatCm: 64 })).toEqual({ stripCm: 320, strips: 27, stripsPerRoll: 3, rolls: 9 });
    expect(wallpaper({ ...base, repeatCm: 90 })).toEqual({ stripCm: 360, strips: 27, stripsPerRoll: 2, rolls: 14 });
  });
  it('telo più lungo del rotolo', () => {
    expect(wallpaper({ ...base, heightM: 11 })).toBeNull();
  });
});

describe('battiscopa', () => {
  it('toglie le porte e aggiunge lo sfrido', () => {
    expect(doorsWidth(openings)).toBeCloseTo(0.9, 9);
    const r = skirting(14, 0.9, 10, 2.4)!;
    expect(r.meters).toBeCloseTo(13.1, 9);
    expect(r.total).toBeCloseTo(14.41, 9);
    expect(r.bars).toBe(7);
  });
  it('porte larghe quanto il perimetro', () => {
    expect(skirting(2, 2, 0, 2)).toBeNull();
  });
});
