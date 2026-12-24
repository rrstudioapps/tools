// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { validateState } from '../../shared/share-state';
import { Loan, LoanSummary, checkpoints, costToDate, effectiveAnnualRate, lowest, summarizeLoan } from './loan-comparison';
import { SHARE_SCHEMA } from './loan-comparison.share';

const base: Loan = { capital: 10_000_00, tan: 6, months: 60, upfront: 0, monthly: 0 };
const run = (over: Partial<Loan> = {}): LoanSummary => {
  const o = summarizeLoan({ ...base, ...over });
  if (!o.ok) throw new Error(o.error);
  return o.summary;
};

/** Piano rifatto qui, senza usare quello dello strumento: rata dalla formula chiusa, interessi mese per mese. */
function independent(capital: number, tan: number, months: number) {
  const i = tan / 1200;
  const payment = Math.round(i === 0 ? capital / months : (capital * i * (1 + i) ** months) / ((1 + i) ** months - 1));
  let balance = capital;
  let interest = 0;
  for (let n = 1; n < months; n++) {
    const q = Math.round(balance * i);
    interest += q;
    balance -= payment - q;
  }
  const q = Math.round(balance * i);
  return { payment, interest: interest + q, last: balance + q };
}

describe('loan-comparison: piano e costi', () => {
  it('coincide con un calcolo indipendente; quote capitale = capitale', () => {
    for (const [capital, tan, months] of [[10_000_00, 6, 60], [150_000_00, 3.25, 240], [999_99, 12.5, 7]] as const) {
      const s = run({ capital, tan, months });
      const ref = independent(capital, tan, months);
      expect(s.payment).toBe(ref.payment);
      expect(s.interest).toBe(ref.interest);
      expect(s.schedule.at(-1)?.payment).toBe(ref.last);
      expect(s.schedule.reduce((a, r) => a + r.principal, 0)).toBe(capital);
      expect(s.schedule.at(-1)?.balance).toBe(0);
    }
  });
  it('tasso zero', () => {
    const s = run({ tan: 0, capital: 1_000_00, months: 3 });
    expect(s.payment).toBe(333_33);
    expect(s.schedule.map((r) => r.payment)).toEqual([333_33, 333_33, 333_34]);
    expect(s.cost).toBe(0);
    expect(s.effectiveRate).toBeCloseTo(0, 6);
  });
  it('costi iniziali e periodici', () => {
    const s = run({ upfront: 200_00, monthly: 2_50 });
    expect(s.fees).toBe(200_00 + 60 * 2_50);
    expect(s.cost).toBe(s.interest + s.fees);
    expect(s.totalPaid).toBe(10_000_00 + s.cost);
    expect(s.monthlyOutlay).toBe(s.payment + 2_50);
    expect(costToDate(s, s.months)).toBe(s.cost);
    expect(costToDate(s, 999)).toBe(s.cost);
    expect(costToDate(s, 1)).toBe(200_00 + 2_50 + 50_00);
  });
  it('errore di durata', () => {
    expect(summarizeLoan({ ...base, months: 601 })).toEqual({ ok: false, error: 'duration' });
  });
});

describe('loan-comparison: costo annuo effettivo', () => {
  it('senza costi è il tasso mensile composto: (1,005)^12 − 1', () => {
    expect(run().effectiveRate).toBeCloseTo((1.005 ** 12 - 1) * 100, 3);
  });
  it('vettore noto: 1000 subito, 1100 dopo 12 mesi = 10% annuo', () => {
    expect(effectiveAnnualRate(1000_00, [...Array<number>(11).fill(0), 1100_00])).toBeCloseTo(10, 8);
  });
  it('il valore attuale al tasso trovato rende il netto (verifica diretta)', () => {
    const s = run({ upfront: 300_00, monthly: 3_00 });
    const r = (1 + s.effectiveRate! / 100) ** (1 / 12) - 1;
    const pv = s.schedule.reduce((a, row) => a + (row.payment + 3_00) / (1 + r) ** row.n, 0);
    expect(pv).toBeCloseTo(9_700_00, 1);
    expect(s.effectiveRate!).toBeGreaterThan(run().effectiveRate!);
  });
  it('costi iniziali pari o superiori al capitale: non definito', () => {
    expect(run({ upfront: 10_000_00 }).effectiveRate).toBeNull();
  });
});

describe('loan-comparison: confronto', () => {
  it('tappe annuali più la fine di ogni prestito', () => {
    expect(checkpoints([run({ months: 30 }), run({ months: 48 })])).toEqual([12, 24, 30, 36, 48]);
    expect(checkpoints([])).toEqual([]);
  });
  it('minimo con parità e senza confronto', () => {
    expect(lowest([3, 1, 2])).toEqual([1]);
    expect(lowest([1, 1])).toEqual([0, 1]);
    expect(lowest([5])).toEqual([]);
    expect(lowest([null, 4])).toEqual([]);
  });
  it('schema del link', () => {
    const s = { three: true, aAmount: '10000', aTan: '6', aMonths: '60', aUpfront: '', aMonthly: '2' };
    expect(validateState(SHARE_SCHEMA, s)).toEqual(s);
  });
});
