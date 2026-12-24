// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { validateState } from '../../shared/share-state';
import { RepaymentInput, RepaymentResult, compareRows, compareToCsv, computeRepayment } from './early-repayment';
import { SHARE_SCHEMA } from './early-repayment.share';

const base: RepaymentInput = { capital: 100_000_00, tan: 3, months: 240, periodicity: 'monthly', paid: 60, mode: 'total', amount: 0, penaltyBp: 0, fee: 0 };
const run = (over: Partial<RepaymentInput> = {}): RepaymentResult => {
  const o = computeRepayment({ ...base, ...over });
  if (!o.ok) throw new Error(o.error);
  return o.result;
};
const sum = (rows: { principal: number }[]) => rows.reduce((a, r) => a + r.principal, 0);

/** Simulazione indipendente: paga la rata data finché il debito non si chiude (o fino a `max` rate). */
function simulate(balance: number, i: number, payment: number, max: number) {
  let interest = 0;
  let n = 0;
  let last = 0;
  while (balance > 0) {
    n++;
    const q = Math.round(balance * i);
    interest += q;
    const quota = n === max || payment - q >= balance ? balance : payment - q;
    balance -= quota;
    last = quota + q;
  }
  return { n, interest, last };
}
const annuity = (c: number, i: number, n: number) => Math.round(i === 0 ? c / n : (c * i * (1 + i) ** n) / ((1 + i) ** n - 1));

describe('early-repayment: estinzione totale', () => {
  it('residuo e interessi risparmiati coincidono con un calcolo indipendente', () => {
    const i = 0.0025;
    const payment = annuity(100_000_00, i, 240);
    let balance = 100_000_00;
    for (let k = 0; k < 60; k++) balance -= payment - Math.round(balance * i);
    const r = run();
    expect(r.balance).toBe(balance);
    expect(r.repaid).toBe(balance);
    expect(r.interestSaved).toBe(simulate(balance, i, payment, 180).interest);
    expect(r.after).toEqual([]);
    expect(r.summaryAfter).toEqual({ payment: 0, count: 0, interest: 0, total: 0 });
    expect(sum(r.before)).toBe(balance);
  });
  it('penale e spese', () => {
    const r = run({ penaltyBp: 100, fee: 50_00 });
    expect(r.penalty).toBe(Math.round(r.balance / 100));
    expect(r.dueNow).toBe(r.balance + r.penalty + 50_00);
    expect(r.netSaving).toBe(r.interestSaved - r.penalty - 50_00);
  });
});

describe('early-repayment: parziale', () => {
  it('rata ridotta: stessa durata, quote capitale = residuo dopo il versamento', () => {
    const r = run({ mode: 'payment', amount: 20_000_00 });
    const rest = r.balance - 20_000_00;
    expect(r.after).toHaveLength(180);
    expect(r.after[0].n).toBe(61);
    expect(r.summaryAfter.payment).toBe(annuity(rest, 0.0025, 180));
    expect(sum(r.after)).toBe(rest);
    expect(r.after.at(-1)?.balance).toBe(0);
    const ref = simulate(rest, 0.0025, annuity(rest, 0.0025, 180), 180);
    expect(r.summaryAfter.interest).toBe(ref.interest);
    expect(r.after.at(-1)?.payment).toBe(ref.last);
  });
  it('durata ridotta: stessa rata, meno rate, ultima più piccola', () => {
    const r = run({ mode: 'duration', amount: 20_000_00 });
    const payment = annuity(100_000_00, 0.0025, 240);
    const ref = simulate(r.balance - 20_000_00, 0.0025, payment, 180);
    expect(r.after).toHaveLength(ref.n);
    expect(r.after.length).toBeLessThan(180);
    expect(r.summaryAfter.payment).toBe(payment);
    expect(r.summaryAfter.interest).toBe(ref.interest);
    expect(r.after.at(-1)?.payment).toBe(ref.last);
    expect(r.after.at(-1)!.payment).toBeLessThanOrEqual(payment);
    expect(sum(r.after)).toBe(r.balance - 20_000_00);
  });
  it('a parità di versamento, ridurre la durata risparmia di più', () => {
    expect(run({ mode: 'duration', amount: 10_000_00 }).interestSaved).toBeGreaterThan(run({ mode: 'payment', amount: 10_000_00 }).interestSaved);
  });
  it('tasso zero: nessun interesse, la penale è tutta perdita', () => {
    const r = run({ capital: 1_200_00, tan: 0, months: 12, paid: 2, mode: 'duration', amount: 250_00, penaltyBp: 200 });
    expect(r.balance).toBe(1_000_00);
    expect(r.after.map((x) => x.payment)).toEqual([100_00, 100_00, 100_00, 100_00, 100_00, 100_00, 100_00, 50_00]);
    expect(r.interestSaved).toBe(0);
    expect(r.netSaving).toBe(-5_00);
  });
  it('rate trimestrali', () => {
    const r = run({ periodicity: 'quarterly', paid: 4, mode: 'payment', amount: 5_000_00 });
    expect(r.after).toHaveLength(76);
    expect(r.summaryAfter.payment).toBe(annuity(r.balance - 5_000_00, 0.0075, 76));
  });
  it('prima della prima rata il residuo è il capitale', () => {
    expect(run({ paid: 0 }).balance).toBe(100_000_00);
  });
});

describe('early-repayment: errori, tabella, link', () => {
  it('rate già pagate e importo fuori limiti', () => {
    expect(computeRepayment({ ...base, paid: 240 })).toEqual({ ok: false, error: 'paid' });
    expect(computeRepayment({ ...base, paid: -1 })).toEqual({ ok: false, error: 'paid' });
    expect(computeRepayment({ ...base, mode: 'payment', amount: 0 })).toEqual({ ok: false, error: 'amount' });
    const balance = run().balance;
    for (const amount of [balance, balance + 1]) {
      expect(computeRepayment({ ...base, mode: 'duration', amount })).toEqual({ ok: false, error: 'amount' });
    }
    expect(computeRepayment({ ...base, months: 241, periodicity: 'quarterly' })).toEqual({ ok: false, error: 'multiple' });
  });
  it('righe affiancate e CSV nelle due lingue', () => {
    const rows = compareRows(run({ capital: 300_00, tan: 0, months: 3, paid: 0, mode: 'duration', amount: 150_00 }));
    expect(rows).toHaveLength(3);
    expect(rows[2].after).toBeNull();
    const csv = compareToCsv(rows, ['n'], 'it').split('\r\n');
    expect(csv[1]).toBe('1;100,00;0,00;100,00;200,00;100,00;0,00;100,00;50,00');
    expect(csv[3]).toBe('3;100,00;0,00;100,00;0,00;;;;');
    expect(compareToCsv(rows, ['n'], 'en')).toContain('2,100.00,0.00,100.00,100.00,50.00,0.00,50.00,0.00');
  });
  it('schema del link', () => {
    const s = { capitalText: '100000', tanText: '3', monthsText: '240', paidText: '60', mode: 'duration', amountText: '20000', penaltyText: '1', feeText: '', periodicity: 'monthly' };
    expect(validateState(SHARE_SCHEMA, s)).toEqual(s);
    expect(validateState(SHARE_SCHEMA, { mode: 'x', periodicity: 'daily' })).toBeNull();
  });
});
