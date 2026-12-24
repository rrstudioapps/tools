// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { CM_PER_IN, computeBodyFat, inRange, navyBodyFat, type Measures } from './body-fat-calculator';

const man: Measures = { sex: 'm', height: 178, neck: 38, waist: 85, hip: 98, weight: 75 };
const woman: Measures = { sex: 'f', height: 165, neck: 32, waist: 70, hip: 95, weight: 60 };

describe('formula US Navy', () => {
  it('versione metrica di Hodgdon e Beckett', () => {
    // 495 / (1,0324 − 0,19077·log10(47) + 0,15456·log10(178)) − 450
    expect(navyBodyFat('m', 178, 38, 85, null)).toBeCloseTo(16.44, 1);
    // 495 / (1,29579 − 0,35004·log10(133) + 0,221·log10(165)) − 450
    expect(navyBodyFat('f', 165, 32, 70, 95)).toBeCloseTo(24.86, 1);
  });
  it('concorda con la versione in pollici del Dipartimento della Difesa', () => {
    const i = (cm: number) => cm / CM_PER_IN;
    const dodM = 86.01 * Math.log10(i(85 - 38)) - 70.041 * Math.log10(i(178)) + 36.76;
    const dodF = 163.205 * Math.log10(i(70 + 95 - 32)) - 97.684 * Math.log10(i(165)) - 78.387;
    expect(Math.abs(navyBodyFat('m', 178, 38, 85, null)! - dodM)).toBeLessThan(1);
    expect(Math.abs(navyBodyFat('f', 165, 32, 70, 95)! - dodF)).toBeLessThan(1);
  });
  it('rifiuta misure incoerenti', () => {
    expect(navyBodyFat('m', 178, 40, 40, null)).toBeNull();
    expect(navyBodyFat('m', 178, 40, 41, null)).toBeNull();
    expect(navyBodyFat('f', 165, 32, 70, null)).toBeNull();
    expect(navyBodyFat('m', 100, 20, 250, null)).toBeNull();
  });
});

describe('computeBodyFat', () => {
  it('masse, FFMI e rapporti', () => {
    const r = computeBodyFat(man)!;
    expect(r.fatMass! + r.leanMass!).toBeCloseTo(75, 6);
    expect(r.fatMass).toBeCloseTo(12.33, 1);
    expect(r.ffmi).toBeCloseTo(19.78, 1);
    expect(r.ffmiAdjusted).toBeCloseTo(19.9, 1);
    expect(r.whr).toBeCloseTo(85 / 98, 6);
    expect(r.whtr).toBeCloseTo(85 / 178, 6);
  });
  it('senza peso o fianchi calcola il resto', () => {
    const r = computeBodyFat({ ...man, weight: null, hip: null })!;
    expect(r.fat).not.toBeNull();
    expect([r.fatMass, r.leanMass, r.ffmi, r.ffmiAdjusted, r.whr]).toEqual([null, null, null, null, null]);
  });
  it('per le donne i fianchi servono', () => {
    expect(computeBodyFat(woman)).not.toBeNull();
    expect(computeBodyFat({ ...woman, hip: null })).toBeNull();
    expect(computeBodyFat({ ...woman, hip: 10 })).toBeNull();
  });
  it('misure fuori intervallo', () => {
    expect(computeBodyFat({ ...man, height: 1.78 })).toBeNull();
    expect(computeBodyFat({ ...man, neck: NaN })).toBeNull();
    expect(inRange('weight', 20)).toBe(true);
    expect(inRange('weight', 401)).toBe(false);
  });
  it('misure incoerenti: percentuale assente ma rapporti presenti', () => {
    const r = computeBodyFat({ ...man, neck: 80, waist: 75 })!;
    expect(r.fat).toBeNull();
    expect(r.whtr).toBeCloseTo(75 / 178, 6);
  });
});
