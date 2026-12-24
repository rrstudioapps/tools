// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Estinzione anticipata di un prestito a rata costante. Importi interi in CENTESIMI.
 * Il piano di partenza (e quello con rata ridotta) è quello di calcolo-rata-mutuo; il piano con durata ridotta
 * mantiene la rata. Il versamento avviene subito dopo il pagamento di una rata (nessun interesse maturato a parte).
 */
import { MortgageError, PERIODICITY_MONTHS, Periodicity, ScheduleRow, computeMortgage } from '../calcolo-rata-mutuo/mutuo';

export type RepaymentMode = 'total' | 'payment' | 'duration';

export interface RepaymentInput {
  capital: number;
  tan: number;
  months: number;
  periodicity: Periodicity;
  /** Rate già pagate. */
  paid: number;
  mode: RepaymentMode;
  /** Capitale rimborsato in anticipo (ignorato se l'estinzione è totale). */
  amount: number;
  /** Penale in punti base sul capitale rimborsato (100 = 1%). */
  penaltyBp: number;
  /** Altre spese fisse dell'operazione. */
  fee: number;
}

export type RepaymentError = MortgageError | 'paid' | 'amount';

export interface PlanSummary {
  /** Prossima rata (0 se il prestito è chiuso). */
  payment: number;
  count: number;
  interest: number;
  total: number;
}

export interface RepaymentResult {
  /** Debito residuo al momento del versamento. */
  balance: number;
  repaid: number;
  penalty: number;
  /** Quanto si versa subito: capitale, penale e spese. */
  dueNow: number;
  before: ScheduleRow[];
  after: ScheduleRow[];
  summaryBefore: PlanSummary;
  summaryAfter: PlanSummary;
  interestSaved: number;
  /** Interessi risparmiati meno penale e spese (negativo se non conviene). */
  netSaving: number;
}

export type RepaymentOutcome = { ok: true; result: RepaymentResult } | { ok: false; error: RepaymentError };

function summarize(rows: readonly ScheduleRow[]): PlanSummary {
  return {
    payment: rows[0]?.payment ?? 0,
    count: rows.length,
    interest: rows.reduce((a, r) => a + r.interest, 0),
    total: rows.reduce((a, r) => a + r.payment, 0),
  };
}

/** Piano che mantiene la rata: al massimo `maxRows` rate, l'ultima chiude il debito. */
function keepPayment(balance: number, rate: number, payment: number, maxRows: number): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let left = balance;
  for (let n = 1; left > 0 && n <= maxRows; n++) {
    const interest = Math.round(left * rate);
    let principal = Math.max(0, Math.min(left, payment - interest));
    if (n === maxRows) principal = left;
    left -= principal;
    rows.push({ n, payment: principal + interest, interest, principal, balance: left });
  }
  return rows;
}

export function computeRepayment(input: RepaymentInput): RepaymentOutcome {
  const { capital, tan, months, periodicity, paid, mode, penaltyBp, fee } = input;
  const original = computeMortgage({ capital, tan, months, periodicity });
  if (!original.ok) return original;
  const { schedule, payment, periods } = original.result;
  if (!Number.isInteger(paid) || paid < 0 || paid >= periods) return { ok: false, error: 'paid' };

  const balance = paid === 0 ? capital : schedule[paid - 1].balance;
  const repaid = mode === 'total' ? balance : input.amount;
  // un parziale pari al residuo è un'estinzione totale: va scelta come tale
  if (!Number.isInteger(repaid) || repaid <= 0 || repaid > balance || (mode !== 'total' && repaid === balance)) {
    return { ok: false, error: 'amount' };
  }

  const before = schedule.slice(paid);
  const rest = balance - repaid;
  const step = PERIODICITY_MONTHS[periodicity];
  let after: ScheduleRow[] = [];
  if (mode === 'payment') {
    const o = computeMortgage({ capital: rest, tan, months: before.length * step, periodicity });
    if (!o.ok) return o;
    after = o.result.schedule;
  } else if (mode === 'duration') {
    after = keepPayment(rest, tan / 100 / (12 / step), payment, before.length);
  }
  // numerazione del piano originale
  after = after.map((r) => ({ ...r, n: r.n + paid }));

  const penalty = Math.round((repaid * penaltyBp) / 10000);
  const summaryBefore = summarize(before);
  const summaryAfter = summarize(after);
  const interestSaved = summaryBefore.interest - summaryAfter.interest;
  return {
    ok: true,
    result: {
      balance,
      repaid,
      penalty,
      dueNow: repaid + penalty + fee,
      before,
      after,
      summaryBefore,
      summaryAfter,
      interestSaved,
      netSaving: interestSaved - penalty - fee,
    },
  };
}

export interface CompareRow {
  n: number;
  before: ScheduleRow;
  /** Assente quando il nuovo piano è già concluso. */
  after: ScheduleRow | null;
}

export function compareRows(r: RepaymentResult): CompareRow[] {
  return r.before.map((before, i) => ({ n: before.n, before, after: r.after[i] ?? null }));
}

/** CSV del confronto: in italiano ";" e virgola decimale, in inglese "," e punto; con BOM per Excel. */
export function compareToCsv(rows: readonly CompareRow[], header: readonly string[], lang: 'it' | 'en'): string {
  const sep = lang === 'it' ? ';' : ',';
  const dec = lang === 'it' ? ',' : '.';
  const money = (cents: number) => {
    const s = String(cents).padStart(3, '0');
    return s.slice(0, -2) + dec + s.slice(-2);
  };
  const cells = (r: ScheduleRow | null) => (r ? [r.payment, r.interest, r.principal, r.balance].map(money) : ['', '', '', '']);
  const lines = [header.join(sep), ...rows.map((r) => [r.n, ...cells(r.before), ...cells(r.after)].join(sep))];
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
