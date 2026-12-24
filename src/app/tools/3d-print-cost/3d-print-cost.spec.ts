// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MATERIALS, lengthFromWeight, printCost, weightFromLength, type PrintJob } from './3d-print-cost';

const BASE: PrintJob = {
  grams: 100, wastePct: 10, pricePerKgCents: 2000, minutes: 300, powerW: 120, energyMicroPerKwh: 250_000,
  printerCents: 30_000, lifeHours: 5000, otherCents: 50, markupPct: 100, copies: 3,
};

describe('lunghezza e peso', () => {
  it('1 kg di PLA da 1,75 mm è lungo circa 335 m', () => {
    expect(lengthFromWeight(1000, MATERIALS.pla, 1.75)).toBeCloseTo(335.3, 1);
  });
  it('da 2,85 mm è lungo circa 126 m', () => {
    expect(lengthFromWeight(1000, MATERIALS.pla, 2.85)).toBeCloseTo(126.4, 1);
  });
  it('le due conversioni si annullano', () => {
    expect(weightFromLength(lengthFromWeight(37.5, 1.27, 1.75), 1.27, 1.75)).toBeCloseTo(37.5, 10);
  });
});

describe('printCost', () => {
  it('somma le voci arrotondate e applica il ricarico', () => {
    expect(printCost(BASE)).toEqual({
      usedGrams: 110,
      materialCents: 220,
      energyWh: 600,
      energyCents: 15,
      wearCents: 30,
      otherCents: 50,
      unitCents: 315,
      unitPriceCents: 630,
      totalCents: 945,
      totalPriceCents: 1890,
    });
  });
  it('senza tempo né extra resta solo il materiale', () => {
    const r = printCost({ ...BASE, minutes: 0, otherCents: 0, markupPct: 0, wastePct: 0, copies: 1 });
    expect(r.unitCents).toBe(200);
    expect(r.totalPriceCents).toBe(200);
  });
  it('arrotonda al centesimo', () => {
    // 1 g a 15,00 €/kg = 1,5 centesimi
    expect(printCost({ ...BASE, grams: 1, wastePct: 0, pricePerKgCents: 1500 }).materialCents).toBe(2);
  });
  it('resta un intero esatto con i valori massimi', () => {
    const r = printCost({
      grams: 100_000, wastePct: 100, pricePerKgCents: 10_000_000, minutes: 600_000, powerW: 10_000, energyMicroPerKwh: 10_000_000,
      printerCents: 100_000_000, lifeHours: 100, otherCents: 10_000_000, markupPct: 1000, copies: 10_000,
    });
    expect(Number.isSafeInteger(r.totalCents)).toBe(true);
    expect(Number.isSafeInteger(r.unitPriceCents)).toBe(true);
  });
});
