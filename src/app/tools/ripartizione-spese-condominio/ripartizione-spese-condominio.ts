// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Ripartizione delle spese condominiali: millesimi con 3 decimali, soldi in centesimi interi,
// resto distribuito con il metodo del resto più alto.
import { parseDecimal } from '../../shared/decimal';

export const MAX_TABLES = 6;
export const MAX_UNITS = 200;
export const MAX_EXPENSES = 100;
export const MAX_NAME = 60;
/** 1000 millesimi espressi in millesimi di millesimo. */
export const FULL_TABLE = 1_000_000;
const MAX_CENTS = 10_000_000_000;

/** Indice della tabella, oppure -1 per la divisione in parti uguali. */
export const EQUAL = -1;

export interface Unit {
  name: string;
  /** Millesimi digitati, uno per tabella. */
  shares: string[];
}

export interface Expense {
  label: string;
  amount: string;
  table: number;
}

export interface Condo {
  tables: string[];
  units: Unit[];
  expenses: Expense[];
}

type Lang = 'it' | 'en';

/** Millesimi in interi (×1000): vuoto = 0, null se non valido. */
export function parseShare(input: string, lang: Lang): number | null {
  if (!input.trim()) return 0;
  const n = parseDecimal(input, lang);
  if (n === null || input.includes('%') || n < 0 || n > 1000 || Number(n.toFixed(3)) !== n)
    return null;
  return Math.round(n * 1000);
}

/** Importo in centesimi, maggiore di zero; null se non valido. */
export function parseCents(input: string, lang: Lang): number | null {
  const n = parseDecimal(input.replace(/€/g, ''), lang);
  if (n === null || input.includes('%') || Number(n.toFixed(2)) !== n) return null;
  const cents = Math.round(n * 100);
  return cents >= 1 && cents <= MAX_CENTS ? cents : null;
}

/**
 * Divide `cents` in proporzione ai pesi interi: a ognuno la parte intera, poi un centesimo a testa a chi ha
 * il resto più alto (a parità, chi viene prima). La somma è sempre `cents`. BigInt: il prodotto supera 2^53.
 */
export function splitCents(cents: number, weights: readonly number[]): number[] {
  const total = weights.reduce((a, b) => a + BigInt(b), 0n);
  if (total === 0n) return weights.map(() => 0);
  const parts = weights.map((w, i) => {
    const product = BigInt(cents) * BigInt(w);
    return { i, share: Number(product / total), rest: product % total };
  });
  let left = cents - parts.reduce((a, p) => a + p.share, 0);
  const out = parts.map((p) => p.share);
  for (const p of [...parts].sort((a, b) =>
    a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1,
  )) {
    if (left <= 0) break;
    out[p.i]++;
    left--;
  }
  return out;
}

export type ProblemCode = 'share' | 'amount' | 'emptyTable' | 'noExpense';

/** `unit`, `table` ed `expense` sono indici da 0. */
export interface Problem {
  code: ProblemCode;
  unit?: number;
  table?: number;
  expense?: number;
}

export interface Statement {
  problems: Problem[];
  /** Somma dei millesimi di ogni tabella (×1000). */
  sums: number[];
  /** Spese considerate (con un importo), nell'ordine di inserimento. */
  rows: { index: number; table: number; cents: number; parts: number[] }[];
  /** Totale per unità, in centesimi. */
  totals: number[];
  total: number;
}

/** Prospetto completo; con `problems` non vuoto le righe non vanno mostrate. Le spese del tutto vuote si ignorano. */
export function buildStatement(condo: Condo, lang: Lang): Statement {
  const problems: Problem[] = [];
  const weights = condo.tables.map((_, t) =>
    condo.units.map((u, unit) => {
      const share = parseShare(u.shares[t] ?? '', lang);
      if (share === null) problems.push({ code: 'share', unit, table: t });
      return share ?? 0;
    }),
  );
  const sums = weights.map((w) => w.reduce((a, b) => a + b, 0));

  const rows: Statement['rows'] = [];
  let filled = 0;
  condo.expenses.forEach((e, index) => {
    if (!e.label.trim() && !e.amount.trim()) return;
    filled++;
    const cents = parseCents(e.amount, lang);
    if (cents === null) {
      problems.push({ code: 'amount', expense: index });
      return;
    }
    const table = e.table >= 0 && e.table < condo.tables.length ? e.table : EQUAL;
    if (table !== EQUAL && sums[table] === 0) {
      problems.push({ code: 'emptyTable', expense: index, table });
      return;
    }
    const parts = splitCents(cents, table === EQUAL ? condo.units.map(() => 1) : weights[table]);
    rows.push({ index, table, cents, parts });
  });
  if (!filled) problems.push({ code: 'noExpense' });

  const totals = condo.units.map((_, u) => rows.reduce((a, r) => a + r.parts[u], 0));
  return { problems, sums, rows, totals, total: rows.reduce((a, r) => a + r.cents, 0) };
}

/** Tabelle usate da almeno una spesa (le parti uguali, se usate, in fondo) e quanto tocca a ogni unità in ciascuna. */
export function byTable(
  statement: Statement,
  units: number,
): { table: number; parts: number[]; cents: number }[] {
  const used = [...new Set(statement.rows.map((r) => r.table))].sort((a, b) =>
    a === EQUAL ? 1 : b === EQUAL ? -1 : a - b,
  );
  return used.map((table) => {
    const rows = statement.rows.filter((r) => r.table === table);
    return {
      table,
      parts: Array.from({ length: units }, (_, u) => rows.reduce((a, r) => a + r.parts[u], 0)),
      cents: rows.reduce((a, r) => a + r.cents, 0),
    };
  });
}

/** Toglie una tabella: le spese che la usavano passano alla prima, quelle delle successive scalano di uno. */
export function removeTable(condo: Condo, index: number): Condo {
  if (condo.tables.length <= 1) return condo;
  return {
    tables: condo.tables.filter((_, i) => i !== index),
    units: condo.units.map((u) => ({ ...u, shares: u.shares.filter((_, i) => i !== index) })),
    expenses: condo.expenses.map((e) => ({
      ...e,
      table: e.table === index ? 0 : e.table > index ? e.table - 1 : e.table,
    })),
  };
}

/** Centesimi → «1.234,56 €» in italiano, «€1,234.56» in inglese. */
export function formatMoney(cents: number, lang: Lang): string {
  const [whole, dec] = plainAmount(cents, 'en').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, lang === 'it' ? '.' : ',');
  return lang === 'it' ? `${grouped},${dec} €` : `€${grouped}.${dec}`;
}

/** Centesimi → «1234,56» (senza separatore delle migliaia: per il CSV). */
export function plainAmount(cents: number, lang: Lang): string {
  return `${Math.floor(cents / 100)}${lang === 'it' ? ',' : '.'}${String(cents % 100).padStart(2, '0')}`;
}
