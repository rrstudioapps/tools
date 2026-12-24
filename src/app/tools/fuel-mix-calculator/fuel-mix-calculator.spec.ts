// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { correctMix, diluteByPercent, diluteByRatio, solveMix } from './fuel-mix-calculator';

describe('miscela', () => {
  it('1:50 = 20 ml per litro', () => {
    expect(solveMix('oil', { fuel: 5, oil: 0, ratio: 50 })?.oil).toBeCloseTo(0.1, 9);
  });
  it('ricava benzina o rapporto', () => {
    expect(solveMix('fuel', { fuel: 0, oil: 0.2, ratio: 40 })?.fuel).toBeCloseTo(8, 9);
    expect(solveMix('ratio', { fuel: 5, oil: 0.2, ratio: 0 })?.ratio).toBeCloseTo(25, 9);
  });
  it('rifiuta dati non validi', () => {
    expect(solveMix('oil', { fuel: 0, oil: 0, ratio: 50 })).toBeNull();
    expect(solveMix('oil', { fuel: 5, oil: 0, ratio: 0.5 })).toBeNull();
    expect(solveMix('fuel', { fuel: 0, oil: NaN, ratio: 50 })).toBeNull();
    expect(solveMix('ratio', { fuel: 1, oil: 2, ratio: 0 })).toBeNull();
    expect(solveMix('oil', { fuel: 100_001, oil: 0, ratio: 50 })).toBeNull();
  });
});

describe('correzione', () => {
  it('miscela grassa: aggiunge benzina', () => {
    const c = correctMix(5, 25, 50)!;
    expect(c.add).toBe('fuel');
    expect(c.amount).toBeCloseTo(5, 9);
    expect(c.fuel / c.oil).toBeCloseTo(50, 9);
  });
  it('miscela magra o benzina pura: aggiunge olio', () => {
    expect(correctMix(5, 50, 25)).toMatchObject({ add: 'oil' });
    expect(correctMix(5, 50, 25)!.amount).toBeCloseTo(0.1, 9);
    expect(correctMix(10, null, 50)!.amount).toBeCloseTo(0.2, 9);
  });
  it('già giusta e dati non validi', () => {
    expect(correctMix(5, 40, 40)?.add).toBe('none');
    expect(correctMix(5, 0, 50)).toBeNull();
    expect(correctMix(-1, null, 50)).toBeNull();
    expect(correctMix(5, null, 2000)).toBeNull();
  });
});

describe('diluizioni', () => {
  it('distingue le due convenzioni di 1:n', () => {
    expect(diluteByRatio(10, 4, 'parts')).toEqual({ concentrate: 2, water: 8, percent: 20 });
    expect(diluteByRatio(10, 4, 'total')).toEqual({ concentrate: 2.5, water: 7.5, percent: 25 });
  });
  it('da percentuale a percentuale', () => {
    expect(diluteByPercent(1, 70, 35)).toEqual({ concentrate: 0.5, water: 0.5, percent: 50 });
    expect(diluteByPercent(2, 10, 10)?.water).toBe(0);
  });
  it('rifiuta concentrazioni impossibili', () => {
    expect(diluteByPercent(1, 10, 20)).toBeNull();
    expect(diluteByPercent(1, 101, 20)).toBeNull();
    expect(diluteByPercent(1, 50, 0)).toBeNull();
    expect(diluteByRatio(1, 0, 'parts')).toBeNull();
  });
});
