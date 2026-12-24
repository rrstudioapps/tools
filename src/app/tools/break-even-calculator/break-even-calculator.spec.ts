// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { validateState } from '../../shared/share-state';
import { BreakEvenInput, chartGeometry, computeBreakEven, levels, parseCents, parseUnits } from './break-even-calculator';
import { SHARE_SCHEMA } from './break-even-calculator.share';

const base: BreakEvenInput = { fixed: 10_000_00, price: 25_00, variable: 15_00, target: null, expected: null };
const run = (over: Partial<BreakEvenInput> = {}) => {
  const o = computeBreakEven({ ...base, ...over });
  if (!o.ok) throw new Error(o.error);
  return o.result;
};

describe('break-even-calculator: calcolo', () => {
  it('esempio da manuale: 10.000 / (25 − 15) = 1000 unità', () => {
    const r = run();
    expect(r.margin).toBe(10_00);
    expect(r.marginPct).toBe(40);
    expect(r.breakEven).toEqual({ units: 1000, revenue: 25_000_00, cost: 25_000_00, profit: 0 });
  });
  it('unità arrotondate per eccesso, anche per un solo centesimo', () => {
    const r = run({ fixed: 10_000_01 });
    expect(r.breakEven.units).toBe(1001);
    expect(r.breakEven.profit).toBe(9_99);
    expect(r.exactUnits).toBeCloseTo(1000.001, 6);
    // il livello precedente è in perdita
    expect(1000 * 25_00 - (10_000_01 + 1000 * 15_00)).toBeLessThan(0);
  });
  it('costi fissi zero: pareggio a zero unità', () => {
    expect(run({ fixed: 0 }).breakEven.units).toBe(0);
  });
  it('utile obiettivo', () => {
    expect(run({ target: 5_000_00 }).target).toEqual({ units: 1500, revenue: 37_500_00, cost: 32_500_00, profit: 5_000_00 });
  });
  it('margine di sicurezza sopra e sotto il pareggio', () => {
    expect(run({ expected: 1250 }).expected).toMatchObject({ safetyUnits: 250, safetyRevenue: 6_250_00, safetyPct: 20, profit: 2_500_00 });
    expect(run({ expected: 800 }).expected).toMatchObject({ safetyUnits: -200, safetyPct: -25, profit: -2_000_00 });
    expect(run({ expected: 0 }).expected?.safetyPct).toBeNull();
  });
  it('prezzo non sopra il costo variabile: nessun pareggio', () => {
    expect(computeBreakEven({ ...base, price: 15_00 })).toEqual({ ok: false, error: 'margin' });
    expect(computeBreakEven({ ...base, price: 10_00 })).toEqual({ ok: false, error: 'margin' });
    expect(computeBreakEven({ ...base, price: 0, variable: 0 })).toEqual({ ok: false, error: 'margin' });
  });
  it('numeri oltre la precisione: errore invece di un risultato sbagliato', () => {
    expect(computeBreakEven({ fixed: 1_000_000_000_00, price: 1_000_000_000_00, variable: 1_000_000_000_00 - 1, target: null, expected: null })).toEqual({ ok: false, error: 'range' });
  });
});

describe('break-even-calculator: ingressi e grafico', () => {
  it('importi nelle due lingue', () => {
    expect(parseCents('10.000,50', 'it')).toBe(10_000_50);
    expect(parseCents('10,000.50', 'en')).toBe(10_000_50);
    expect(parseCents('200,000', 'en')).toBe(200_000_00);
    expect(parseCents('€ 0,29', 'it')).toBe(29);
    for (const bad of ['', '-1', 'abc', '1,234', '2000000000']) expect(parseCents(bad, 'it'), bad).toBeNull();
    expect(parseUnits('1.500', 'it')).toBe(1500);
    expect(parseUnits('1,5', 'it')).toBeNull();
  });
  it('il punto di pareggio sta nel disegno e la tabella lo comprende', () => {
    const r = run({ fixed: 10_000_01, expected: 5000 });
    const c = chartGeometry({ ...base, fixed: 10_000_01 }, r);
    expect(c.maxUnits).toBe(5750);
    expect(c.point.x).toBeGreaterThan(0);
    expect(c.point.x).toBeLessThan(640);
    expect(c.point.y).toBeGreaterThan(0);
    const rows = levels({ ...base, fixed: 10_000_01 }, r);
    expect(rows.map((l) => l.units)).toContain(1001);
    expect(rows[0].units).toBe(0);
  });
  it('schema del link', () => {
    const s = { fixedText: '10.000', priceText: '25', variableText: '15', targetText: '', expectedText: '1200' };
    expect(validateState(SHARE_SCHEMA, s)).toEqual(s);
    expect(validateState(SHARE_SCHEMA, { priceText: 'x'.repeat(31) })).toBeNull();
  });
});
