// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';

/**
 * Stima indicativa del regime forfettario. Logica pura, importi in centesimi interi, percentuali in punti base
 * (1 % = 100). Nessuna tabella annuale: coefficienti e aliquote sono valori modificabili dell'utente.
 */

/** Importo massimo accettato (euro). */
export const MAX_EUR = 100_000_000;
/** Soglia di ricavi del regime forfettario, in centesimi (85.000 €). */
export const THRESHOLD_CENTS = 8_500_000;
/** Soglia oltre la quale si esce dal regime già nell'anno (100.000 €), in centesimi. */
export const HARD_THRESHOLD_CENTS = 10_000_000;
/** Riduzione dei contributi artigiani/commercianti: si paga il 65 % (punti base). */
export const REDUCED_PAY_BP = 6500;

export type InpsKind = 'separata' | 'artcomm';

/** Gruppi di attività più comuni con il coefficiente di redditività (punti base). */
export const ATECO_GROUPS = [
  { id: 'food', coeffBp: 4000 },
  { id: 'trade', coeffBp: 4000 },
  { id: 'hospitality', coeffBp: 4000 },
  { id: 'streetFood', coeffBp: 4000 },
  { id: 'streetOther', coeffBp: 5400 },
  { id: 'brokers', coeffBp: 6200 },
  { id: 'other', coeffBp: 6700 },
  { id: 'professional', coeffBp: 7800 },
  { id: 'construction', coeffBp: 8600 },
] as const;
export type AtecoId = (typeof ATECO_GROUPS)[number]['id'];

export type ForfError = 'turnover' | 'coeff' | 'tax' | 'inps';

export interface ForfInput {
  turnoverCents: number;
  coeffBp: number;
  /** Aliquota dell'imposta sostitutiva (5 % o 15 %, ma modificabile), punti base. */
  taxBp: number;
  inpsKind: InpsKind;
  inpsBp: number;
  /** Riduzione del 35 % sui contributi: vale solo per artigiani e commercianti. */
  reduction: boolean;
}

export interface ForfOutput {
  /** Reddito forfettario = fatturato × coefficiente. */
  incomeCents: number;
  inpsCents: number;
  taxableCents: number;
  taxCents: number;
  netCents: number;
  /** Quanto resta ogni 100 € fatturati, in centesimi. */
  per100Cents: number;
  overThreshold: boolean;
  overHardThreshold: boolean;
}

export type ForfResult = { ok: true; value: ForfOutput } | { ok: false; error: ForfError };

/** Importo in euro scritto dall'utente → centesimi; null se non valido, negativo o enorme. */
export function parseCents(text: string, lang: 'it' | 'en'): number | null {
  const n = parseDecimal(text, lang);
  if (n === null || n < 0 || n > MAX_EUR) return null;
  return Math.round(n * 100);
}

/** Percentuale scritta dall'utente → punti base; null se non valida o oltre il massimo (di norma 100 %). */
export function parseBp(text: string, lang: 'it' | 'en', max = 100): number | null {
  const n = parseDecimal(text, lang);
  if (n === null || n < 0 || n > max) return null;
  return Math.round(n * 100);
}

/** Centesimi × punti base / 10000, arrotondato al centesimo. */
function mulBp(cents: number, bp: number): number {
  return Math.round((cents * bp) / 10_000);
}

export function computeForfettario(i: ForfInput): ForfResult {
  if (!Number.isInteger(i.turnoverCents) || i.turnoverCents <= 0 || i.turnoverCents > MAX_EUR * 100) return { ok: false, error: 'turnover' };
  if (i.coeffBp <= 0 || i.coeffBp > 10_000) return { ok: false, error: 'coeff' };
  if (i.taxBp < 0 || i.taxBp > 10_000) return { ok: false, error: 'tax' };
  if (i.inpsBp < 0 || i.inpsBp > 10_000) return { ok: false, error: 'inps' };

  const income = mulBp(i.turnoverCents, i.coeffBp);
  let inps = mulBp(income, i.inpsBp);
  if (i.inpsKind === 'artcomm' && i.reduction) inps = mulBp(inps, REDUCED_PAY_BP);
  // i contributi versati sono deducibili dal reddito imponibile
  const taxable = Math.max(0, income - inps);
  const tax = mulBp(taxable, i.taxBp);
  const net = i.turnoverCents - inps - tax;
  return {
    ok: true,
    value: {
      incomeCents: income,
      inpsCents: inps,
      taxableCents: taxable,
      taxCents: tax,
      netCents: net,
      per100Cents: Math.round((net * 10_000) / i.turnoverCents),
      overThreshold: i.turnoverCents > THRESHOLD_CENTS,
      overHardThreshold: i.turnoverCents > HARD_THRESHOLD_CENTS,
    },
  };
}

/** Centesimi → testo con migliaia e due decimali (1.234,56 in italiano, 1,234.56 in inglese). */
export function formatCents(cents: number, lang: 'it' | 'en'): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'it' ? '.' : ',');
  const frac = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${int}${lang === 'it' ? ',' : '.'}${frac}`;
}
