// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';

/**
 * Calcolo indicativo del TFR. Logica pura: gli importi sono in centesimi interi, i ratei in giorni esatti.
 * Nessuna tabella annuale: inflazione, aliquote e anticipi sono valori scelti dall'utente.
 */

/** Importo massimo accettato (euro): oltre non ha senso e i prodotti in centesimi restano interi sicuri. */
export const MAX_EUR = 100_000_000;
/** Durata massima del rapporto di lavoro, in anni. */
export const MAX_YEARS = 60;
/** Quota fissa della rivalutazione, in punti base (1,5 %). */
export const FIXED_BP = 150;
/** Contributo dello 0,50% della retribuzione al Fondo pensioni dei lavoratori dipendenti, tolto dalla quota (L. 297/1982, art. 3). */
export const IVS_BP = 50;

export type TfrError = 'ral' | 'hire' | 'end' | 'order' | 'span' | 'infl' | 'advance' | 'sub' | 'sep';

export interface TfrInput {
  ralCents: number;
  /** Data di assunzione, AAAA-MM-GG. */
  hire: string;
  /** Data di cessazione, AAAA-MM-GG. */
  end: string;
  /** Inflazione ISTAT annua in punti base (2 % = 200). */
  inflBp: number;
  advanceCents: number;
  /** Aliquota dell'imposta sostitutiva sulla rivalutazione, punti base. */
  subBp: number;
  /** Aliquota media della tassazione separata, punti base. */
  sepBp: number;
  /** Contributo tolto dalla quota annua, punti base della retribuzione (di norma IVS_BP = 0,50%). */
  ivsBp: number;
}

export interface TfrYear {
  year: number;
  days: number;
  quotaCents: number;
  revalCents: number;
  fundCents: number;
}

export interface TfrOutput {
  days: number;
  quotaAnnualCents: number;
  /** Somma delle quote annue (senza rivalutazione). */
  quotaCents: number;
  revalCents: number;
  subTaxCents: number;
  /** TFR lordo maturato: quote + rivalutazione lorda. */
  grossCents: number;
  advanceCents: number;
  /** Dopo imposta sostitutiva e anticipi, prima della tassazione separata. */
  afterAdvanceCents: number;
  sepBaseCents: number;
  sepTaxCents: number;
  netCents: number;
  years: TfrYear[];
}

export type TfrResult = { ok: true; value: TfrOutput } | { ok: false; error: TfrError };

/** Importo in euro scritto dall'utente → centesimi; null se non valido, negativo o enorme. */
export function parseCents(text: string, lang: 'it' | 'en'): number | null {
  const n = parseDecimal(text, lang);
  if (n === null || n < 0 || n > MAX_EUR) return null;
  return Math.round(n * 100);
}

/** Percentuale scritta dall'utente → punti base (1,5 → 150); null se non valida o fuori da min..max. */
export function parseBp(text: string, lang: 'it' | 'en', max = 100): number | null {
  const n = parseDecimal(text, lang);
  if (n === null || n < 0 || n > max) return null;
  return Math.round(n * 100);
}

/** Numero di giorni dal 1970 (UTC) di una data AAAA-MM-GG valida; null altrimenti. */
export function dayNumber(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2200) return null;
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return Math.round(t / 86_400_000);
}

const dayOf = (y: number, month: number, day: number): number => Math.round(Date.UTC(y, month - 1, day) / 86_400_000);
const yearOf = (n: number): number => new Date(n * 86_400_000).getUTCFullYear();

/** Centesimi × punti base / 10000, arrotondato al centesimo. */
function mulBp(cents: number, bp: number): number {
  return Math.round((cents * bp) / 10_000);
}

export function computeTfr(i: TfrInput): TfrResult {
  if (!Number.isInteger(i.ralCents) || i.ralCents <= 0) return { ok: false, error: 'ral' };
  const h = dayNumber(i.hire);
  if (h === null) return { ok: false, error: 'hire' };
  const e = dayNumber(i.end);
  if (e === null) return { ok: false, error: 'end' };
  if (e < h) return { ok: false, error: 'order' };
  const y0 = yearOf(h);
  const y1 = yearOf(e);
  if (y1 - y0 + 1 > MAX_YEARS) return { ok: false, error: 'span' };
  if (i.inflBp < 0 || i.inflBp > 5000) return { ok: false, error: 'infl' };
  if (i.subBp < 0 || i.subBp > 10_000) return { ok: false, error: 'sub' };
  if (i.sepBp < 0 || i.sepBp > 10_000) return { ok: false, error: 'sep' };
  if (i.advanceCents < 0) return { ok: false, error: 'advance' };

  // quota annua = retribuzione / 13,5, meno il contributo dello 0,50% della retribuzione
  const quotaAnnualCents = Math.round((i.ralCents * 2) / 27) - mulBp(i.ralCents, i.ivsBp);
  // coefficiente di rivalutazione annuo: 1,5 % + 75 % dell'inflazione
  const rate = (FIXED_BP + 0.75 * i.inflBp) / 10_000;

  const years: TfrYear[] = [];
  let fund = 0;
  let quotaTot = 0;
  let revalTot = 0;
  let subTot = 0;
  for (let y = y0; y <= y1; y++) {
    const start = dayOf(y, 1, 1);
    const diy = dayOf(y, 12, 31) - start + 1;
    const from = Math.max(h, start);
    const to = Math.min(e, dayOf(y, 12, 31));
    const days = to - from + 1;
    // il fondo di inizio anno si rivaluta per l'intero anno, o per i giorni fino alla cessazione nell'ultimo
    const frac = y === y1 ? (to - start + 1) / diy : 1;
    const reval = Math.round(fund * rate * frac);
    const tax = mulBp(reval, i.subBp);
    const quota = Math.round((quotaAnnualCents * days) / diy);
    fund += reval - tax + quota;
    quotaTot += quota;
    revalTot += reval;
    subTot += tax;
    years.push({ year: y, days, quotaCents: quota, revalCents: reval, fundCents: fund });
  }

  const due = quotaTot + revalTot - subTot;
  if (i.advanceCents > due) return { ok: false, error: 'advance' };
  const afterAdvance = due - i.advanceCents;
  const sepBase = Math.max(0, quotaTot - i.advanceCents);
  const sepTax = mulBp(sepBase, i.sepBp);
  return {
    ok: true,
    value: {
      days: e - h + 1,
      quotaAnnualCents,
      quotaCents: quotaTot,
      revalCents: revalTot,
      subTaxCents: subTot,
      grossCents: quotaTot + revalTot,
      advanceCents: i.advanceCents,
      afterAdvanceCents: afterAdvance,
      sepBaseCents: sepBase,
      sepTaxCents: sepTax,
      netCents: afterAdvance - sepTax,
      years,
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
