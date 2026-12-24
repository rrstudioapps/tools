// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_COMPONENTS, PERIODS, combine, downtimeSeconds, errorBudget, fromDowntime, fromPercent, nines, parseComponents, splitDuration, type Period,
} from './uptime-calculator';

const minutes = (percent: number, period: Period) => downtimeSeconds(fromPercent(percent)!, period) / 60;
const num = (s: string) => Number(s.replace(',', '.'));

describe('fermo consentito (tabella «High availability» di Wikipedia: anno di 365,25 giorni)', () => {
  it.each<[number, Period, number]>([
    [99, 'year', 3.65 * 1440],
    [99, 'month', 7.31 * 60],
    [99, 'week', 1.68 * 60],
    [99, 'day', 14.4],
    [99.9, 'year', 8.77 * 60],
    [99.9, 'month', 43.83],
    [99.9, 'week', 10.08],
    [99.99, 'year', 52.6],
    [99.99, 'month', 4.38],
    [99.999, 'year', 5.26],
    [99.999, 'month', 26.3 / 60],
  ])('%s%% per %s', (percent, period, expected) => {
    expect(minutes(percent, period) / expected).toBeCloseTo(1, 2);
  });

  it('mese e trimestre sono frazioni dell\'anno', () => {
    expect(PERIODS.month * 12).toBe(PERIODS.year);
    expect(PERIODS.quarter * 4).toBe(PERIODS.year);
  });
});

describe('conversioni', () => {
  it('da fermo a disponibilità e ritorno', () => {
    expect(1 - fromDowntime(864, 'day')!).toBeCloseTo(0.99, 12);
    expect(downtimeSeconds(fromDowntime(100, 'week')!, 'week')).toBeCloseTo(100, 9);
  });
  it('rifiuta valori fuori intervallo', () => {
    for (const p of [-1, 100.1, NaN, Infinity]) expect(fromPercent(p)).toBeNull();
    expect(fromDowntime(-1, 'day')).toBeNull();
    expect(fromDowntime(86_401, 'day')).toBeNull();
    expect(fromDowntime(86_400, 'day')).toBe(1);
  });
  it('conta i nove', () => {
    expect([99, 99.9, 99.95, 99.999, 90, 89, 100].map((p) => nines(fromPercent(p)!))).toEqual([2, 3, 3, 5, 1, null, null]);
  });
  it('divide la durata', () => {
    expect(splitDuration(90_061.4)).toEqual({ d: 1, h: 1, min: 1, s: 1 });
    expect(splitDuration(59.6)).toEqual({ d: 0, h: 0, min: 1, s: 0 });
  });
});

describe('serie e parallelo', () => {
  it('in serie si moltiplicano le disponibilità, in parallelo le indisponibilità', () => {
    expect(1 - combine([0.01, 0.01], 'series')).toBeCloseTo(0.9801, 12);
    expect(1 - combine([0.01, 0.01], 'parallel')).toBeCloseTo(0.9999, 12);
    expect(combine([1e-9, 1e-9], 'series') / 2e-9).toBeCloseTo(1, 8);
    expect(combine([0, 0], 'series')).toBe(0);
    expect(combine([1, 0.5], 'series')).toBe(1);
    expect(combine([0, 0.5], 'parallel')).toBe(0);
  });

  it('legge righe con nome, virgola e copie', () => {
    const p = parseComponents('web 99,9\n\nDatabase primario: 99.5% x2\n99\nrotto\nx 101\n99 x0', num);
    expect(p.components.map((c) => [c.name, c.replicas])).toEqual([['web', 1], ['Database primario', 2], ['', 1]]);
    expect(p.components[1].unavailability).toBeCloseTo(0.000025, 12);
    expect(p.bad).toEqual([5, 6, 7]);
  });

  it('ha un tetto ai componenti', () => {
    expect(parseComponents('99\n'.repeat(MAX_COMPONENTS), num).tooMany).toBe(false);
    expect(parseComponents('99\n'.repeat(MAX_COMPONENTS + 1), num).tooMany).toBe(true);
  });
});

describe('budget di errore', () => {
  it('99,9% su 30 giorni = 43,2 minuti', () => {
    const b = errorBudget(fromPercent(99.9)!, 30 * 86_400, 600);
    expect(b.allowed).toBeCloseTo(2592, 6);
    expect(b.remaining).toBeCloseTo(1992, 6);
    expect(b.used).toBeCloseTo(600 / 2592, 9);
  });
  it('segnala lo sforamento e il budget nullo', () => {
    expect(errorBudget(0.001, 86_400, 100).remaining).toBeLessThan(0);
    expect(errorBudget(0, 86_400, 0)).toEqual({ allowed: 0, remaining: 0, used: null });
    expect(errorBudget(fromPercent(99.9)!, 30 * 86_400, 2592).remaining).toBe(0);
  });
});
