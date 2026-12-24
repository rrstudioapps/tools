// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { cdf, curve, fieldsFor, quantile, show, solve, upperTail, type Outcome, type Solution } from './percentile-zscore';

function sol(o: Outcome): Solution {
  if (!o.ok) throw new Error(`${o.field}: ${o.error}`);
  return o.solution;
}
const row = (o: Outcome, key: string) => sol(o).rows.find((r) => r.key === key)!.value;

describe('distribuzione normale', () => {
  it('valori delle tavole', () => {
    expect(cdf(0, 'normal')).toBeCloseTo(0.5, 14);
    expect(cdf(1, 'normal')).toBeCloseTo(0.8413447460685429, 13);
    expect(cdf(1.96, 'normal')).toBeCloseTo(0.9750021048517796, 13);
    expect(cdf(-2.5, 'normal')).toBeCloseTo(0.006209665325776132, 14);
  });
  it('code lontane senza perdita di cifre', () => {
    expect(upperTail(6, 'normal') / 9.865876450376946e-10).toBeCloseTo(1, 10);
    expect(upperTail(10, 'normal') / 7.619853024160525e-24).toBeCloseTo(1, 10);
  });
  it('quantili', () => {
    expect(quantile(0.975, 'normal')).toBeCloseTo(1.959963984540054, 10);
    expect(quantile(0.95, 'normal')).toBeCloseTo(1.6448536269514722, 10);
    expect(quantile(0.005, 'normal')).toBeCloseTo(-2.575829303548901, 10);
    expect(quantile(0.5, 'normal')).toBe(0);
  });
});

describe('t di Student', () => {
  it('valori critici delle tavole', () => {
    expect(quantile(0.975, 't', 1)).toBeCloseTo(12.706204736, 6);
    expect(quantile(0.95, 't', 5)).toBeCloseTo(2.015048373, 7);
    expect(quantile(0.975, 't', 10)).toBeCloseTo(2.228138852, 7);
    expect(quantile(0.995, 't', 20)).toBeCloseTo(2.84533971, 7);
    expect(quantile(0.975, 't', 30)).toBeCloseTo(2.042272456, 7);
  });
  it('forme chiuse con 1 e 2 gradi di libertà', () => {
    expect(cdf(1, 't', 1)).toBeCloseTo(0.75, 12);
    expect(cdf(1, 't', 2)).toBeCloseTo(0.5 + 1 / (2 * Math.sqrt(3)), 12);
    expect(cdf(-1, 't', 1)).toBeCloseTo(0.25, 12);
  });
  it('con moltissimi gradi di libertà tende alla normale', () => {
    expect(cdf(1.96, 't', 1e6)).toBeCloseTo(cdf(1.96, 'normal'), 6);
  });
});

describe('solve', () => {
  it('punteggio z e percentile', () => {
    const o = solve('value', 'normal', 'two', { mean: 100, sd: 15, x: 130 });
    expect(row(o, 'z')).toBe(2);
    expect(row(o, 'percentile')).toBeCloseTo(97.72498680518208, 10);
    expect(row(o, 'two')).toBeCloseTo(0.04550026389635842, 12);
  });
  it('dal percentile al valore', () => {
    expect(row(solve('percentile', 'normal', 'two', { mean: 100, sd: 15, p: 97.5 }), 'x')).toBeCloseTo(129.39945976810081, 8);
    const t = sol(solve('percentile', 't', 'two', { df: 10, p: 97.5 }));
    expect(t.rows.map((r) => r.key)).toEqual(['t']);
  });
  it('probabilità tra due valori', () => {
    const o = solve('between', 'normal', 'two', { mean: 0, sd: 1, a: -1, b: 1 });
    expect(row(o, 'between')).toBeCloseTo(0.6826894921370859, 12);
    expect(row(o, 'outside')).toBeCloseTo(0.31731050786291415, 12);
    expect(row(solve('between', 'normal', 'two', { mean: 0, sd: 1, a: 8, b: 9 }), 'between')).toBeGreaterThan(0);
    expect(solve('between', 't', 'two', { df: 5, ta: 2, tb: 1 })).toEqual({ ok: false, field: 'tb', error: 'order' });
  });
  it('valori critici a una e due code', () => {
    expect(row(solve('critical', 'normal', 'two', { alpha: 0.05 }), 'critical.two')).toBeCloseTo(1.959963985, 8);
    expect(row(solve('critical', 'normal', 'right', { alpha: 0.05 }), 'critical')).toBeCloseTo(1.644853627, 8);
    expect(row(solve('critical', 't', 'left', { df: 5, alpha: 0.05 }), 'critical')).toBeCloseTo(-2.015048373, 7);
  });
  it('intervallo di confidenza con t e con sigma nota', () => {
    const t = solve('ci', 't', 'two', { mean: 50, sd: 10, n: 25, level: 95 });
    // t(0,975; 24) = 2,063898562
    expect(row(t, 'margin')).toBeCloseTo(4.127797123, 7);
    expect(row(t, 'low')).toBeCloseTo(45.872202877, 7);
    const z = solve('ci', 'normal', 'two', { mean: 50, sd: 10, n: 100, level: 95 });
    expect(row(z, 'high')).toBeCloseTo(51.959963985, 8);
  });
  it('errori sui campi', () => {
    const fail = (field: string, error: string) => ({ ok: false, field, error });
    expect(solve('value', 'normal', 'two', { mean: null, sd: 1, x: 1 })).toEqual(fail('mean', 'number'));
    expect(solve('value', 'normal', 'two', { mean: 0, sd: 0, x: 1 })).toEqual(fail('sd', 'positive'));
    expect(solve('value', 't', 'two', { df: 0.5, t: 1 })).toEqual(fail('df', 'df'));
    expect(solve('critical', 'normal', 'two', { alpha: 1 })).toEqual(fail('alpha', 'range01'));
    expect(solve('percentile', 't', 'two', { df: 3, p: 100 })).toEqual(fail('p', 'percent'));
    expect(solve('ci', 't', 'two', { mean: 0, sd: 1, n: 1, level: 95 })).toEqual(fail('n', 'n'));
    expect(solve('ci', 'normal', 'two', { mean: 0, sd: 1, n: 2.5, level: 95 })).toEqual(fail('n', 'n'));
  });
  it('campi richiesti', () => {
    expect(fieldsFor('value', 't')).toEqual(['df', 't']);
    expect(row(solve('value', 't', 'two', { df: 10, t: 2.228138852 }), 'two')).toBeCloseTo(0.05, 8);
    expect(fieldsFor('between', 'normal')).toEqual(['mean', 'sd', 'a', 'b']);
    expect(fieldsFor('critical', 'normal')).toEqual(['alpha']);
  });
});

describe('curva e formato', () => {
  it('disegna le aree visibili e le tacche in unità dei dati', () => {
    const c = curve('normal', sol(solve('value', 'normal', 'two', { mean: 100, sd: 15, x: 130 })));
    expect(c.line.startsWith('M0.00 ')).toBe(true);
    expect(c.areas).toHaveLength(1);
    expect(c.ticks.map((t) => t.value)).toEqual([55, 70, 85, 100, 115, 130, 145]);
    expect(curve('normal', sol(solve('value', 'normal', 'two', { mean: 0, sd: 1, x: -9 }))).areas).toEqual([]);
    expect(curve('normal', sol(solve('critical', 'normal', 'two', { alpha: 0.05 }))).areas).toHaveLength(2);
  });
  it('estremi: probabilità minime e valori enormi senza NaN', () => {
    expect(upperTail(1e200, 'normal')).toBe(0);
    expect(upperTail(1e200, 't', 3)).toBe(0);
    expect(quantile(1 - 1e-12, 't', 1) / 3.183e11).toBeCloseTo(1, 3);
    expect(solve('percentile', 't', 'two', { df: 1, p: 1e-200 })).toEqual({ ok: false, field: 'p', error: 'percent' });
  });
  it('scrive i numeri nella lingua', () => {
    expect(show(0.975002104, 'it', 7)).toBe('0,9750021');
    expect(show(7.619853e-24, 'it')).toBe('7,6199e-24');
    expect(show(0, 'en')).toBe('0');
  });
});
