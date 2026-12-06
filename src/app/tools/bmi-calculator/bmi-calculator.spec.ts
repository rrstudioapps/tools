// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  basalMetabolicRate, classifyBmi, computeBmi, computeEnergy, feetInchesToCm, isMinor, isValidAge, lbToKg, round1,
} from './bmi-calculator';

describe('BMI', () => {
  it('calcola BMI e intervallo nella norma', () => {
    const r = computeBmi(70, 175);
    expect(r).toEqual({ ok: true, bmi: 22.9, cls: 'normal', minKg: 56.7, maxKg: 76.3 });
  });

  it('classi OMS ai confini', () => {
    expect(classifyBmi(18.4)).toBe('under');
    expect(classifyBmi(18.5)).toBe('normal');
    expect(classifyBmi(24.9)).toBe('normal');
    expect(classifyBmi(25)).toBe('over');
    expect(classifyBmi(29.9)).toBe('over');
    expect(classifyBmi(30)).toBe('obese1');
    expect(classifyBmi(34.9)).toBe('obese1');
    expect(classifyBmi(35)).toBe('obese2');
    expect(classifyBmi(39.9)).toBe('obese2');
    expect(classifyBmi(40)).toBe('obese3');
  });

  it('classifica sul valore arrotondato mostrato (24,96 → 25,0 sovrappeso)', () => {
    const r = computeBmi(80.0, 179); // 24,97
    expect(r.ok && r.bmi).toBe(25);
    expect(r.ok && r.cls).toBe('over');
  });

  it('rifiuta peso e altezza fuori limiti o non numerici', () => {
    expect(computeBmi(19.9, 170)).toEqual({ ok: false, error: 'weight' });
    expect(computeBmi(501, 170)).toEqual({ ok: false, error: 'weight' });
    expect(computeBmi(NaN, 170)).toEqual({ ok: false, error: 'weight' });
    expect(computeBmi(70, 99)).toEqual({ ok: false, error: 'height' });
    expect(computeBmi(70, 251)).toEqual({ ok: false, error: 'height' });
    expect(computeBmi(70, Infinity)).toEqual({ ok: false, error: 'height' });
    expect(computeBmi(20, 100)).toMatchObject({ ok: true, bmi: 20 });
  });

  it('converte libbre e piedi/pollici', () => {
    expect(round1(lbToKg(154))).toBe(69.9);
    expect(feetInchesToCm(5, 9)).toBeCloseTo(175.26, 2);
    expect(feetInchesToCm(0, 0)).toBe(0);
    expect(feetInchesToCm(5, 12)).toBeNull();
    expect(feetInchesToCm(-1, 3)).toBeNull();
    expect(feetInchesToCm(NaN, 3)).toBeNull();
  });
});

describe('fabbisogno calorico', () => {
  it('Mifflin-St Jeor uomo e donna', () => {
    expect(basalMetabolicRate(80, 180, 30, 'm')).toBe(1780);
    expect(basalMetabolicRate(80, 180, 30, 'f')).toBe(1614);
  });

  it('totale e obiettivi arrotondati dal valore non arrotondato', () => {
    const r = computeEnergy(80, 180, 30, 'm', 'sedentary');
    expect(r).toEqual({
      ok: true,
      value: { bmr: 1780, tdee: 2136, goals: { lose20: 1709, lose10: 1922, maintain: 2136, gain10: 2350 } },
    });
  });

  it('livello molto attivo', () => {
    const r = computeEnergy(80, 180, 30, 'm', 'veryActive');
    expect(r.ok && r.value.tdee).toBe(3382);
  });

  it('errori: età non valida, minorenne, peso o altezza', () => {
    expect(computeEnergy(70, 170, 0, 'f', 'light')).toEqual({ ok: false, error: 'age' });
    expect(computeEnergy(70, 170, 30.5, 'f', 'light')).toEqual({ ok: false, error: 'age' });
    expect(computeEnergy(70, 170, 121, 'f', 'light')).toEqual({ ok: false, error: 'age' });
    expect(computeEnergy(70, 170, 17, 'f', 'light')).toEqual({ ok: false, error: 'minor' });
    expect(computeEnergy(70, 170, 18, 'f', 'light').ok).toBe(true);
    expect(computeEnergy(10, 170, 30, 'f', 'light')).toEqual({ ok: false, error: 'weight' });
    expect(computeEnergy(70, 90, 30, 'f', 'light')).toEqual({ ok: false, error: 'height' });
  });

  it('età: validità e minorenni', () => {
    expect(isValidAge(1)).toBe(true);
    expect(isValidAge(NaN)).toBe(false);
    expect(isMinor(17)).toBe(true);
    expect(isMinor(18)).toBe(false);
    expect(isMinor(0)).toBe(false);
  });
});
