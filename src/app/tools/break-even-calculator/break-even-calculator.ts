// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Punto di pareggio (break-even). Importi interi in CENTESIMI, quantità intere.
 * Margine di contribuzione = prezzo − costo variabile; unità di pareggio = costi fissi / margine,
 * arrotondate per eccesso (mezza unità non si vende).
 */
import { parseDecimal } from '../../shared/decimal';

export const MAX_MONEY_CENTS = 1_000_000_000_00; // 1 miliardo
export const MAX_UNITS = 1_000_000_000;

/** Importo digitato → centesimi (al massimo due decimali, da 0 a un miliardo); null se non valido. */
export function parseCents(input: string, lang: 'it' | 'en'): number | null {
  const n = parseDecimal(input.replace(/€/g, ''), lang);
  if (n === null || n < 0) return null;
  const cents = Math.round(n * 100);
  return Math.abs(n * 100 - cents) < 1e-4 && cents <= MAX_MONEY_CENTS ? cents : null;
}

/** Quantità intera digitata (0 - un miliardo, con o senza separatori delle migliaia). */
export function parseUnits(input: string, lang: 'it' | 'en'): number | null {
  const n = parseDecimal(input, lang);
  return n !== null && Number.isInteger(n) && n >= 0 && n <= MAX_UNITS ? n : null;
}

export interface BreakEvenInput {
  fixed: number;
  price: number;
  variable: number;
  /** Utile desiderato (null = non richiesto). */
  target: number | null;
  /** Vendite previste in unità (null = non richieste). */
  expected: number | null;
}

export interface Level {
  units: number;
  revenue: number;
  cost: number;
  profit: number;
}

export interface BreakEvenResult {
  /** Margine di contribuzione unitario (centesimi). */
  margin: number;
  /** Margine di contribuzione in percentuale del prezzo. */
  marginPct: number;
  /** Unità di pareggio non arrotondate (costi fissi / margine). */
  exactUnits: number;
  breakEven: Level;
  target: Level | null;
  expected: (Level & { safetyUnits: number; safetyRevenue: number; safetyPct: number | null }) | null;
}

export type BreakEvenOutcome = { ok: true; result: BreakEvenResult } | { ok: false; error: 'margin' | 'range' };

/** Ricavi, costi e utile a un dato numero di unità. */
export function levelAt(units: number, fixed: number, price: number, variable: number): Level {
  const revenue = units * price;
  const cost = fixed + units * variable;
  return { units, revenue, cost, profit: revenue - cost };
}

const safe = (l: Level) => Number.isSafeInteger(l.revenue) && Number.isSafeInteger(l.cost);

/** Divisione per eccesso fra interi, senza passare da un quoziente in virgola mobile. */
function ceilDiv(a: number, b: number): number {
  const rest = a % b;
  return (a - rest) / b + (rest > 0 ? 1 : 0);
}

export function computeBreakEven(input: BreakEvenInput): BreakEvenOutcome {
  const { fixed, price, variable, target, expected } = input;
  const margin = price - variable;
  if (margin <= 0) return { ok: false, error: 'margin' };
  const breakEven = levelAt(ceilDiv(fixed, margin), fixed, price, variable);
  const goal = target === null ? null : levelAt(ceilDiv(fixed + target, margin), fixed, price, variable);
  const plan = expected === null ? null : levelAt(expected, fixed, price, variable);
  if (![breakEven, goal, plan].every((l) => l === null || safe(l))) return { ok: false, error: 'range' };
  return {
    ok: true,
    result: {
      margin,
      marginPct: (margin / price) * 100,
      exactUnits: fixed / margin,
      breakEven,
      target: goal,
      expected: plan && {
        ...plan,
        safetyUnits: plan.units - breakEven.units,
        safetyRevenue: plan.revenue - breakEven.revenue,
        // senza vendite previste la percentuale non ha senso
        safetyPct: plan.units > 0 ? ((plan.units - breakEven.units) / plan.units) * 100 : null,
      },
    },
  };
}

/** Estremo destro del grafico: il doppio del pareggio, allargato a obiettivo e vendite previste. */
export function chartMaxUnits(r: BreakEvenResult): number {
  return Math.max(10, r.breakEven.units * 2, Math.ceil((r.target?.units ?? 0) * 1.15), Math.ceil((r.expected?.units ?? 0) * 1.15));
}

export const CHART = { width: 640, height: 320, left: 12, right: 12, top: 16, bottom: 12 } as const;

export interface Chart {
  maxUnits: number;
  maxMoney: number;
  revenue: string;
  cost: string;
  fixed: string;
  point: { x: number; y: number };
}

/** Geometria del grafico: tre rette (ricavi, costi totali, costi fissi) e il punto di pareggio. */
export function chartGeometry(input: BreakEvenInput, r: BreakEvenResult): Chart {
  const maxUnits = chartMaxUnits(r);
  const maxMoney = Math.max(maxUnits * input.price, input.fixed + maxUnits * input.variable, 1);
  const w = CHART.width - CHART.left - CHART.right;
  const h = CHART.height - CHART.top - CHART.bottom;
  const x = (u: number) => Math.round((CHART.left + (u / maxUnits) * w) * 10) / 10;
  const y = (v: number) => Math.round((CHART.top + h - (v / maxMoney) * h) * 10) / 10;
  const line = (a: number, b: number) => `M${x(0)} ${y(a)}L${x(maxUnits)} ${y(b)}`;
  return {
    maxUnits,
    maxMoney,
    revenue: line(0, maxUnits * input.price),
    cost: line(input.fixed, input.fixed + maxUnits * input.variable),
    fixed: line(input.fixed, input.fixed),
    point: { x: x(r.exactUnits), y: y(r.exactUnits * input.price) },
  };
}

/** Righe della tabella che accompagna il grafico: cinque livelli equidistanti più il pareggio. */
export function levels(input: BreakEvenInput, r: BreakEvenResult): Level[] {
  const max = chartMaxUnits(r);
  const units = new Set([0, 1, 2, 3, 4].map((i) => Math.round((max * i) / 4)));
  units.add(r.breakEven.units);
  return [...units].sort((a, b) => a - b).map((u) => levelAt(u, input.fixed, input.price, input.variable)).filter(safe);
}
