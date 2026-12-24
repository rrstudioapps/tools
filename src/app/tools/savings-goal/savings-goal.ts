// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Obiettivo di risparmio. Logica pura, senza DOM e senza Angular. Tutti gli importi sono in centesimi interi.
 *
 * Modello: ogni mese si accreditano gli interessi (tasso annuo / 12 sul saldo, arrotondati al centesimo)
 * e poi si fa il versamento, a fine mese. La simulazione si ferma appena il saldo raggiunge l'obiettivo,
 * così i numeri restano interi esatti anche con tassi e durate grandi.
 */

export const MAX_CENTS = 100_000_000_000; // un miliardo di euro
export const MAX_RATE_PCT = 50;
/** Durata massima che si può chiedere (50 anni). */
export const MAX_PLAN_MONTHS = 600;
/** Oltre questo numero di mesi l'obiettivo è considerato irraggiungibile (100 anni). */
export const MAX_SIM_MONTHS = 1200;

export interface YearRow {
  /** Mese a cui si riferisce la riga (12, 24, … e l'ultimo). */
  month: number;
  deposited: number;
  interest: number;
  balance: number;
}

export interface Plan {
  /** Versamento mensile. */
  monthly: number;
  /** Mesi necessari a raggiungere l'obiettivo. */
  months: number;
  /** Capitale iniziale più versamenti. */
  deposited: number;
  interest: number;
  balance: number;
  rows: YearRow[];
}

export type PlanError = 'target' | 'initial' | 'rate' | 'months' | 'monthly' | 'reached' | 'never';
export type PlanOutcome = { ok: true; plan: Plan } | { ok: false; error: PlanError };

export interface GoalInput {
  target: number;
  initial: number;
  /** Tasso annuo nominale in percentuale (3 = 3%). */
  ratePct: number;
}

/** Interesse di un mese in centesimi; il tasso è in millesimi di punto per restare fra interi. */
function monthInterest(balance: number, rateMilli: number): number {
  return Math.round((balance * rateMilli) / 1_200_000);
}

/** Simula finché il saldo raggiunge l'obiettivo; null se non ci arriva entro `limit` mesi. */
function simulate(input: GoalInput, monthly: number, limit: number): Plan | null {
  const rateMilli = Math.round(input.ratePct * 1000);
  let balance = input.initial;
  let deposited = input.initial;
  let interest = 0;
  const rows: YearRow[] = [];
  for (let month = 1; month <= limit; month++) {
    const i = monthInterest(balance, rateMilli);
    interest += i;
    deposited += monthly;
    balance += i + monthly;
    const done = balance >= input.target;
    if (done || month % 12 === 0) rows.push({ month, deposited, interest, balance });
    if (done) return { monthly, months: month, deposited, interest, balance, rows };
  }
  return null;
}

const cents = (v: number): boolean => Number.isInteger(v) && v >= 0 && v <= MAX_CENTS;

function checkGoal(input: GoalInput): PlanError | null {
  if (!cents(input.target) || input.target === 0) return 'target';
  if (!cents(input.initial)) return 'initial';
  if (!(input.ratePct >= 0 && input.ratePct <= MAX_RATE_PCT)) return 'rate';
  if (input.initial >= input.target) return 'reached';
  return null;
}

/** Il più piccolo versamento mensile (al centesimo) che raggiunge l'obiettivo entro `months` mesi. */
export function planByMonths(input: GoalInput, months: number): PlanOutcome {
  const error = checkGoal(input);
  if (error) return { ok: false, error };
  if (!(Number.isInteger(months) && months >= 1 && months <= MAX_PLAN_MONTHS)) return { ok: false, error: 'months' };
  let lo = 0;
  // con questo importo l'obiettivo è raggiunto già al primo mese
  let hi = input.target - input.initial;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (simulate(input, mid, months)) hi = mid;
    else lo = mid + 1;
  }
  const plan = simulate(input, lo, months);
  return plan ? { ok: true, plan } : { ok: false, error: 'never' };
}

/** Quando si raggiunge l'obiettivo versando `monthly` ogni mese. */
export function planByDeposit(input: GoalInput, monthly: number): PlanOutcome {
  const error = checkGoal(input);
  if (error) return { ok: false, error };
  if (!cents(monthly)) return { ok: false, error: 'monthly' };
  const plan = simulate(input, monthly, MAX_SIM_MONTHS);
  return plan ? { ok: true, plan } : { ok: false, error: 'never' };
}

/** Versamento mensile senza interessi, arrotondato per eccesso al centesimo. */
export function withoutInterest(input: GoalInput, months: number): number {
  return Math.ceil((input.target - input.initial) / months);
}

export function splitMonths(months: number): { years: number; months: number } {
  return { years: Math.floor(months / 12), months: months % 12 };
}

/** Mese di arrivo se il primo versamento è alla fine del mese di partenza (`month` da 0 a 11). */
export function arrivalMonth(year: number, month: number, months: number): { year: number; month: number } {
  const total = year * 12 + month + months - 1;
  return { year: Math.floor(total / 12), month: total % 12 };
}
