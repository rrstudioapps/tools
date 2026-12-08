// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { RAV_TIERS, RavInput, addYears, autoTier, computeRavvedimento, formatDay, parseIsoDay, periodInterest, periodsValid, RavResult } from './ravvedimento-operoso';

const d = (s: string): number => parseIsoDay(s)!;

function run(over: Partial<RavInput>): RavResult {
  const r = computeRavvedimento({
    amount: 100000,
    dueDay: d('2026-03-16'),
    payDay: d('2026-03-20'),
    choice: 'auto',
    customBp: 0,
    periods: [{ startDay: 0, rateBp: 250 }],
    ...over,
  });
  if (typeof r === 'string') throw new Error(r);
  return r;
}

describe('date', () => {
  it('accetta solo date reali tra il 2000 e il 2100', () => {
    expect(parseIsoDay('2026-02-29')).toBeNull();
    expect(parseIsoDay('2028-02-29')).not.toBeNull();
    expect(parseIsoDay('1999-12-31')).toBeNull();
    expect(parseIsoDay('2101-01-01')).toBeNull();
    expect(parseIsoDay('26-03-16')).toBeNull();
    expect(parseIsoDay('')).toBeNull();
  });
  it('formatta gg/mm/aaaa e addYears porta il 29/2 al 28/2', () => {
    expect(formatDay(d('2026-03-05'))).toBe('05/03/2026');
    expect(addYears(d('2028-02-29'), 1)).toBe(d('2029-02-28'));
    expect(addYears(d('2026-03-16'), 2)).toBe(d('2028-03-16'));
  });
});

describe('tipo di ravvedimento (automatico)', () => {
  const due = d('2026-03-16');
  const tier = (days: number) => autoTier(due, due + days).id;
  it('confini dei giorni', () => {
    expect(tier(1)).toBe('sprint');
    expect(tier(14)).toBe('sprint');
    expect(tier(15)).toBe('breve');
    expect(tier(30)).toBe('breve');
    expect(tier(31)).toBe('d90');
    expect(tier(90)).toBe('d90');
    expect(tier(91)).toBe('y1');
  });
  it('confini degli anni', () => {
    expect(autoTier(due, d('2027-03-16')).id).toBe('y1');
    expect(autoTier(due, d('2027-03-17')).id).toBe('y2');
    expect(autoTier(due, d('2028-03-16')).id).toBe('y2');
    expect(autoTier(due, d('2028-03-17')).id).toBe('oltre');
  });
  it('la tabella ha sei tipi con sanzioni crescenti', () => {
    expect(RAV_TIERS.map((t) => t.bp)).toEqual([10, 150, 167, 375, 429, 500]);
  });
});

describe('sanzione', () => {
  it('sprint: 0,1% per ogni giorno', () => {
    // 4 giorni su 1.000 € = 0,4% = 4,00 €
    const r = run({});
    expect(r.daysLate).toBe(4);
    expect(r.sanctionBp).toBe(40);
    expect(r.sanction).toBe(400);
  });
  it('14 giorni: 1,4%; 15 giorni: 1,5% fisso', () => {
    expect(run({ payDay: d('2026-03-30') }).sanction).toBe(1400);
    expect(run({ payDay: d('2026-03-31') }).sanction).toBe(1500);
  });
  it('arrotonda al centesimo', () => {
    // 33,33 € al 1,67% = 0,5566… → 0,56
    expect(run({ amount: 3333, payDay: d('2026-05-01') }).sanction).toBe(56);
  });
  it('tipo scelto a mano e avviso di incoerenza', () => {
    const r = run({ choice: 'oltre' });
    expect(r.sanction).toBe(5000);
    expect(r.mismatch).toBe(true);
    expect(run({ choice: 'sprint' }).mismatch).toBe(false);
  });
  it('sanzione libera', () => {
    const r = run({ choice: 'custom', customBp: 250 });
    expect(r.tier).toBeNull();
    expect(r.sanction).toBe(2500);
    expect(r.mismatch).toBe(false);
  });
});

describe('interessi', () => {
  it('un anno intero non bisestile: importo × tasso', () => {
    expect(periodInterest(100000, 250, d('2026-01-01'), d('2026-12-31'))).toBe(2500);
  });
  it('un anno bisestile usa 366', () => {
    expect(periodInterest(100000, 250, d('2028-01-01'), d('2028-12-31'))).toBe(2500);
  });
  it('periodo a cavallo di due anni', () => {
    // 1.000 € al 2,5% dal 31/12/2027 al 01/01/2028: 1 giorno su 365 + 1 giorno su 366 (2028 bisestile)
    const exact = (100000 * 250) / 10000 / 365 + (100000 * 250) / 10000 / 366;
    expect(periodInterest(100000, 250, d('2027-12-31'), d('2028-01-01'))).toBe(Math.round(exact));
  });
  it('4 giorni al 2,5% su 1.000 € = 0,27 €', () => {
    // il primo periodo parte dal giorno dopo la scadenza: 17-20 marzo = 4 giorni
    const r = run({});
    expect(r.interestRows![0].days).toBe(4);
    expect(r.interest).toBe(27);
    expect(r.total).toBe(100000 + 400 + 27);
  });
  it('tasso zero: interessi zero', () => {
    expect(run({ periods: [{ startDay: 0, rateBp: 0 }] }).interest).toBe(0);
  });
  it('più periodi: giorni esatti e somma', () => {
    const r = run({
      payDay: d('2026-04-30'),
      periods: [
        { startDay: 0, rateBp: 250 },
        { startDay: d('2026-04-01'), rateBp: 400 },
      ],
    });
    const [a, b] = r.interestRows!;
    expect(a.days).toBe(15); // 17-31 marzo
    expect(b.days).toBe(30); // 1-30 aprile
    expect(a.days + b.days).toBe(r.daysLate);
    expect(r.interest).toBe(a.cents + b.cents);
  });
  it('senza periodi o con periodi fuori ordine: niente interessi', () => {
    expect(run({ periods: [] }).interest).toBeNull();
    const bad = run({
      payDay: d('2026-04-30'),
      periods: [
        { startDay: 0, rateBp: 250 },
        { startDay: d('2026-03-10'), rateBp: 400 },
      ],
    });
    expect(bad.interest).toBeNull();
    expect(bad.total).toBeNull();
    expect(bad.sanction).toBeGreaterThan(0);
  });
  it('periodsValid', () => {
    expect(periodsValid([], 10)).toBe(false);
    expect(periodsValid([{ startDay: 5, rateBp: 1 }, { startDay: 5, rateBp: 1 }], 10)).toBe(false);
    expect(periodsValid([{ startDay: 5, rateBp: 1 }, { startDay: 11, rateBp: 1 }], 10)).toBe(false);
    expect(periodsValid([{ startDay: 5, rateBp: 1 }, { startDay: 10, rateBp: 1 }], 10)).toBe(true);
  });
});

describe('caso di riferimento (screenshot)', () => {
  it('1.000 € dal 16/3 al 30/4 con tasso 2,5% poi 4% dal 1/4: totale 1.021,02 €', () => {
    const r = run({
      payDay: d('2026-04-30'),
      periods: [
        { startDay: 0, rateBp: 250 },
        { startDay: d('2026-04-01'), rateBp: 400 },
      ],
    });
    expect(r.sanction).toBe(1670);
    expect(r.interestRows!.map((x) => x.cents)).toEqual([103, 329]);
    expect(r.total).toBe(102102);
  });
});

describe('errori e limiti', () => {
  const base = { dueDay: d('2026-03-16'), payDay: d('2026-03-20'), choice: 'auto' as const, customBp: 0, periods: [] };
  it('importo non valido', () => {
    expect(computeRavvedimento({ ...base, amount: 0 })).toBe('amount');
    expect(computeRavvedimento({ ...base, amount: -5 })).toBe('amount');
    expect(computeRavvedimento({ ...base, amount: 1e12 })).toBe('amount');
    expect(computeRavvedimento({ ...base, amount: 1.5 })).toBe('amount');
  });
  it('pagamento non in ritardo', () => {
    expect(computeRavvedimento({ ...base, amount: 100, payDay: base.dueDay })).toBe('notLate');
    expect(computeRavvedimento({ ...base, amount: 100, payDay: base.dueDay - 3 })).toBe('notLate');
  });
  it('importo massimo con ritardo lungo: interi esatti', () => {
    const r = run({ amount: 100_000_000_000, payDay: d('2035-03-16'), choice: 'oltre' });
    expect(r.sanction).toBe(5_000_000_000);
    expect(Number.isSafeInteger(r.interest!)).toBe(true);
  });
});
