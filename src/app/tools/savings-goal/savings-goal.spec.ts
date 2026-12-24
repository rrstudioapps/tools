// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_CENTS, arrivalMonth, planByDeposit, planByMonths, splitMonths, withoutInterest, type Plan, type PlanOutcome } from './savings-goal';

const plan = (o: PlanOutcome): Plan => {
  if (!o.ok) throw new Error('atteso un piano, errore: ' + o.error);
  return o.plan;
};
const goal = { target: 1_000_000, initial: 0, ratePct: 0 };

describe('savings-goal: quanto versare', () => {
  it('senza interessi divide e arrotonda per eccesso', () => {
    const p = plan(planByMonths(goal, 24));
    expect(p.monthly).toBe(41_667);
    expect(p.months).toBe(24);
    expect(p.balance).toBe(1_000_008);
    expect(withoutInterest(goal, 24)).toBe(41_667);
  });

  it('coincide con la formula della rendita posticipata (1% al mese per 12 mesi)', () => {
    // 100 × ((1,01^12 − 1) / 0,01) = 1268,25
    const p = plan(planByMonths({ target: 126_825, initial: 0, ratePct: 12 }, 12));
    expect(p.monthly).toBe(10_000);
    expect(p.balance).toBe(126_825);
    expect(p.interest).toBe(6_825);
    expect(p.deposited).toBe(120_000);
  });

  it('il versamento è il minimo possibile', () => {
    const input = { target: 2_000_000, initial: 300_000, ratePct: 3 };
    const p = plan(planByMonths(input, 48));
    const less = plan(planByDeposit(input, p.monthly - 1));
    expect(less.months).toBeGreaterThan(48);
  });

  it('dice quando il solo capitale iniziale basta', () => {
    const p = plan(planByMonths({ target: 1_050, initial: 1_000, ratePct: 12 }, 24));
    expect(p.monthly).toBe(0);
    expect(p.months).toBe(5);
  });

  it('dà una riga per anno più l\'ultimo mese', () => {
    const p = plan(planByMonths(goal, 30));
    expect(p.rows.map((r) => r.month)).toEqual([12, 24, 30]);
    expect(p.rows.at(-1)?.balance).toBe(p.balance);
  });

  it('resta esatto con importi e tassi al limite', () => {
    const p = plan(planByMonths({ target: MAX_CENTS, initial: MAX_CENTS - 1, ratePct: 50 }, 600));
    expect(p.monthly).toBe(0);
    expect(p.months).toBe(1);
    expect(Number.isSafeInteger(p.balance)).toBe(true);
  });
});

describe('savings-goal: quando si arriva', () => {
  it('conta i mesi', () => {
    const p = plan(planByDeposit(goal, 30_000));
    expect(p.months).toBe(34);
    expect(p.balance).toBe(1_020_000);
  });

  it('gli interessi accorciano il tempo', () => {
    expect(plan(planByDeposit({ ...goal, ratePct: 5 }, 30_000)).months).toBeLessThan(34);
  });

  it('riconosce l\'obiettivo irraggiungibile', () => {
    expect(planByDeposit(goal, 0)).toEqual({ ok: false, error: 'never' });
    expect(planByDeposit(goal, 1)).toEqual({ ok: false, error: 'never' });
  });
});

describe('savings-goal: validazione e date', () => {
  it('rifiuta i valori non validi', () => {
    expect(planByMonths({ ...goal, target: 0 }, 12)).toEqual({ ok: false, error: 'target' });
    expect(planByMonths({ ...goal, target: NaN }, 12)).toEqual({ ok: false, error: 'target' });
    expect(planByMonths({ ...goal, initial: -1 }, 12)).toEqual({ ok: false, error: 'initial' });
    expect(planByMonths({ ...goal, initial: 1_000_000 }, 12)).toEqual({ ok: false, error: 'reached' });
    expect(planByMonths({ ...goal, ratePct: 51 }, 12)).toEqual({ ok: false, error: 'rate' });
    expect(planByMonths({ ...goal, ratePct: NaN }, 12)).toEqual({ ok: false, error: 'rate' });
    expect(planByMonths(goal, 0)).toEqual({ ok: false, error: 'months' });
    expect(planByMonths(goal, 601)).toEqual({ ok: false, error: 'months' });
    expect(planByDeposit(goal, NaN)).toEqual({ ok: false, error: 'monthly' });
  });

  it('calcola anni, mesi e mese di arrivo', () => {
    expect(splitMonths(34)).toEqual({ years: 2, months: 10 });
    expect(arrivalMonth(2026, 11, 1)).toEqual({ year: 2026, month: 11 });
    expect(arrivalMonth(2026, 11, 2)).toEqual({ year: 2027, month: 0 });
    expect(arrivalMonth(2027, 0, 34)).toEqual({ year: 2029, month: 9 });
  });
});
