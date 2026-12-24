// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Confronto di prestiti a rata mensile costante. Importi interi in CENTESIMI; il piano di ammortamento è quello
 * di calcolo-rata-mutuo. Il costo annuo effettivo è una STIMA ricavata dai flussi di cassa (non è il TAEG ufficiale).
 */
import { MortgageError, ScheduleRow, computeMortgage } from '../calcolo-rata-mutuo/mutuo';

export interface Loan {
  capital: number;
  /** TAN annuo in percentuale. */
  tan: number;
  months: number;
  /** Costi pagati subito (istruttoria, perizia…). */
  upfront: number;
  /** Costo aggiunto a ogni rata (incasso rata, polizza…). */
  monthly: number;
}

export interface LoanSummary {
  payment: number;
  /** Rata più costo periodico. */
  monthlyOutlay: number;
  interest: number;
  fees: number;
  /** Interessi + costi: quanto costa il prestito oltre al capitale. */
  cost: number;
  totalPaid: number;
  /** Costo annuo effettivo stimato in percentuale; null se i costi iniziali assorbono tutto il capitale. */
  effectiveRate: number | null;
  months: number;
  schedule: ScheduleRow[];
  upfront: number;
  periodic: number;
}

export type LoanOutcome = { ok: true; summary: LoanSummary } | { ok: false; error: MortgageError };

/**
 * Tasso mensile r tale che il valore attuale dei pagamenti eguagli il netto ricevuto, riportato all'anno come
 * (1 + r)^12 − 1. Il valore attuale decresce con r: basta la bisezione.
 */
export function effectiveAnnualRate(net: number, flows: readonly number[]): number | null {
  if (net <= 0 || flows.reduce((a, f) => a + f, 0) < net) return null;
  const presentValue = (r: number) => {
    let v = 0;
    // schema di Horner dall'ultima rata alla prima
    for (let k = flows.length - 1; k >= 0; k--) v = (v + flows[k]) / (1 + r);
    return v;
  };
  let low = 0;
  let high = 1;
  while (presentValue(high) > net) {
    high *= 2;
    if (high > 1e6) return null;
  }
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    if (presentValue(mid) > net) low = mid;
    else high = mid;
  }
  const annual = (Math.pow(1 + (low + high) / 2, 12) - 1) * 100;
  return Number.isFinite(annual) ? annual : null;
}

export function summarizeLoan(loan: Loan): LoanOutcome {
  const o = computeMortgage({ capital: loan.capital, tan: loan.tan, months: loan.months, periodicity: 'monthly' });
  if (!o.ok) return o;
  const { schedule, payment, totalInterest } = o.result;
  const fees = loan.upfront + loan.monthly * loan.months;
  return {
    ok: true,
    summary: {
      payment,
      monthlyOutlay: payment + loan.monthly,
      interest: totalInterest,
      fees,
      cost: totalInterest + fees,
      totalPaid: loan.capital + totalInterest + fees,
      effectiveRate: effectiveAnnualRate(loan.capital - loan.upfront, schedule.map((r) => r.payment + loan.monthly)),
      months: loan.months,
      schedule,
      upfront: loan.upfront,
      periodic: loan.monthly,
    },
  };
}

/** Interessi e costi pagati fino al mese indicato (compreso). */
export function costToDate(s: LoanSummary, month: number): number {
  const n = Math.min(month, s.months);
  let cost = s.upfront + s.periodic * n;
  for (let i = 0; i < n; i++) cost += s.schedule[i].interest;
  return cost;
}

/** Mesi da mostrare nella tabella nel tempo: ogni anno, più la fine di ciascun prestito. */
export function checkpoints(loans: readonly LoanSummary[]): number[] {
  const max = Math.max(0, ...loans.map((l) => l.months));
  const set = new Set(loans.map((l) => l.months));
  for (let m = 12; m < max; m += 12) set.add(m);
  return [...set].sort((a, b) => a - b);
}

/** Indici dei prestiti col valore minimo (più d'uno in caso di parità); vuoto se c'è meno di un confronto. */
export function lowest(values: readonly (number | null)[]): number[] {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return [];
  const min = Math.min(...known);
  return values.flatMap((v, i) => (v !== null && Math.abs(v - min) < 1e-9 ? [i] : []));
}
