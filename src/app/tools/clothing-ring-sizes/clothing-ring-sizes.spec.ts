// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  CLOTHING, footLength, parseUkRing, ringCircumference, ringSizes, shoeSizes, suggestSize, ukRing,
} from './clothing-ring-sizes';

describe('anelli', () => {
  it('US: diametro 0,458″ + 0,032″ per misura', () => {
    expect(ringCircumference('us', 7)! / Math.PI).toBeCloseTo(0.682 * 25.4, 6);
  });
  it('UK: C = 40 mm, 1,25 mm per lettera', () => {
    expect(ringCircumference('uk', parseUkRing('C')!)).toBe(40);
    expect(ringCircumference('uk', parseUkRing('M')!)).toBe(52.5);
    expect(ringCircumference('uk', parseUkRing('Z')!)).toBe(68.75);
  });
  it('legge le mezze misure UK e rifiuta il resto', () => {
    for (const t of ['M½', 'm 1/2', 'M.5', 'M,5']) expect(parseUkRing(t)).toBe(12.5);
    for (const t of ['', 'MM', '12', 'M¼']) expect(parseUkRing(t)).toBeNull();
    expect(ukRing(53.125)).toBe('M½');
    expect(ukRing(75)).toBeNull();
  });
  it('converte la misura italiana 14 (54 mm)', () => {
    const s = ringSizes(ringCircumference('it', 14)!);
    expect(s).toMatchObject({ iso: 54, it: 14, us: 6.75, uk: 'N' });
    expect(s.diameter).toBeCloseTo(17.19, 2);
  });
  it('rispetta i limiti', () => {
    expect(ringCircumference('circumference', 37.5)).toBe(37.5);
    expect(ringCircumference('circumference', 76)).toBe(76);
    expect(ringCircumference('circumference', 76.1)).toBeNull();
    expect(ringCircumference('diameter', 5)).toBeNull();
    expect(ringSizes(37.5).it).toBeNull();
  });
});

describe('scarpe', () => {
  it('26 cm', () => {
    expect(shoeSizes(26)).toEqual({ cm: 26, eu: 41.5, uk: 7.5, usm: 8.5, usw: 10 });
  });
  it('andata e ritorno', () => {
    expect(footLength('eu', 42)).toBeCloseTo(26.5, 6);
    expect(shoeSizes(footLength('uk', 8)!).uk).toBe(8);
    expect(shoeSizes(footLength('usw', 7)!).usw).toBe(7);
    expect(shoeSizes(footLength('usm', 9.5)!).usm).toBe(9.5);
  });
  it('fuori intervallo', () => {
    expect(footLength('cm', 19.9)).toBeNull();
    expect(footLength('eu', 60)).toBeNull();
    expect(footLength('usm', -3)).toBeNull();
  });
});

describe('abbigliamento', () => {
  it('le tabelle crescono', () => {
    for (const table of Object.values(CLOTHING)) {
      table.slice(1).forEach((r, i) => {
        expect(r.it).toBe(table[i].it + 2);
        expect(r.chest).toBeGreaterThan(table[i].chest);
        expect(r.waist).toBeGreaterThan(table[i].waist);
        expect(r.hips).toBeGreaterThan(table[i].hips);
      });
    }
  });
  it('prende la taglia più grande fra le misure', () => {
    expect(suggestSize('women', { chest: 88, waist: 70, hips: 96 })).toEqual({ index: 2, mixed: false });
    expect(suggestSize('women', { chest: 88, waist: 70, hips: 103 })).toEqual({ index: 4, mixed: true });
    expect(suggestSize('men', { chest: 96, waist: null, hips: null })).toEqual({ index: 2, mixed: false });
  });
  it('senza misure o oltre la tabella', () => {
    expect(suggestSize('men', { chest: null, waist: null, hips: null })).toBeNull();
    expect(suggestSize('men', { chest: 140, waist: 84, hips: null })?.index).toBe(-1);
  });
});
