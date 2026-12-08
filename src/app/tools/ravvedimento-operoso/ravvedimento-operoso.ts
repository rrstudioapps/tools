// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { roundDiv } from '../calcolo-iva/iva';

/** Importo massimo ammesso (centesimi): 1 miliardo di euro, perché i prodotti restino interi esatti. */
export const MAX_AMOUNT_CENTS = 100_000_000_000;

/** Limite di un tipo di ravvedimento: giorni dalla scadenza oppure anni (data di pagamento entro scadenza + N anni). */
export type RavLimit = { days: number } | { years: number } | null;

export interface RavTier {
  id: 'sprint' | 'breve' | 'd90' | 'y1' | 'y2' | 'oltre';
  limit: RavLimit;
  /** Sanzione come frazione esatta dell'importo (num/den). Per lo sprint è la misura al giorno. */
  num: number;
  den: number;
  perDay: boolean;
}

/** Quale disciplina delle sanzioni si applica: dipende dalla data della violazione, cioè dalla scadenza. */
export type RavRegime = 'dlgs87' | 'old';

/** Il D.Lgs. 87/2024 vale per le violazioni commesse dal 1° settembre 2024. */
export const DLGS87_FROM = '2024-09-01';

/**
 * Sanzioni ridotte per i versamenti dal 1/9/2024 (art. 13 D.Lgs. 471/1997 e art. 13 D.Lgs. 472/1997 come modificati
 * dal D.Lgs. 87/2024): sanzione base 25%, dimezzata (12,5%) entro 90 giorni e, entro 14 giorni, 1/15 per giorno;
 * il ravvedimento la riduce a 1/10 entro 30 giorni, 1/9 entro 90, 1/8 entro un anno, 1/7 entro due, 1/6 oltre.
 */
export const RAV_TIERS: readonly RavTier[] = [
  { id: 'sprint', limit: { days: 14 }, num: 1, den: 1200, perDay: true }, // 12,5% / 15 / 10 ≈ 0,0833% al giorno
  { id: 'breve', limit: { days: 30 }, num: 1, den: 80, perDay: false }, // 12,5% / 10 = 1,25%
  { id: 'd90', limit: { days: 90 }, num: 1, den: 72, perDay: false }, // 12,5% / 9 ≈ 1,39%
  { id: 'y1', limit: { years: 1 }, num: 1, den: 32, perDay: false }, // 25% / 8 = 3,125%
  { id: 'y2', limit: { years: 2 }, num: 1, den: 28, perDay: false }, // 25% / 7 ≈ 3,57%
  { id: 'oltre', limit: null, num: 1, den: 24, perDay: false }, // 25% / 6 ≈ 4,17%
];

/** Sanzioni ridotte per le violazioni fino al 31/8/2024: base 30%, dimezzata entro 90 giorni, 1/15 per giorno entro 14. */
export const RAV_TIERS_OLD: readonly RavTier[] = [
  { id: 'sprint', limit: { days: 14 }, num: 1, den: 1000, perDay: true }, // 15% / 15 / 10 = 0,1% al giorno
  { id: 'breve', limit: { days: 30 }, num: 3, den: 200, perDay: false }, // 15% / 10 = 1,5%
  { id: 'd90', limit: { days: 90 }, num: 1, den: 60, perDay: false }, // 15% / 9 ≈ 1,67%
  { id: 'y1', limit: { years: 1 }, num: 3, den: 80, perDay: false }, // 30% / 8 = 3,75%
  { id: 'y2', limit: { years: 2 }, num: 3, den: 70, perDay: false }, // 30% / 7 ≈ 4,29%
  { id: 'oltre', limit: null, num: 1, den: 20, perDay: false }, // 30% / 6 = 5%
];

export function regimeFor(dueDay: number): RavRegime {
  return dueDay >= (parseIsoDay(DLGS87_FROM) as number) ? 'dlgs87' : 'old';
}

export function tiersFor(dueDay: number): readonly RavTier[] {
  return regimeFor(dueDay) === 'dlgs87' ? RAV_TIERS : RAV_TIERS_OLD;
}

/** Misura della sanzione in punti base (anche frazionari), per mostrarla in percentuale. */
export function tierBp(t: RavTier, days = 1): number {
  return (10_000 * t.num * (t.perDay ? days : 1)) / t.den;
}

export type RavTierChoice = 'auto' | RavTier['id'] | 'custom';
export const RAV_TIER_CHOICES: readonly RavTierChoice[] = ['auto', ...RAV_TIERS.map((t) => t.id), 'custom'];

// ---- Date come numero di giorni dal 1/1/1970 (UTC, niente ore legali) ----

const DAY_MS = 86_400_000;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/** "2026-03-31" → giorni dal 1970; null se non è una data reale tra il 2000 e il 2100. */
export function parseIsoDay(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < MIN_YEAR || y > MAX_YEAR) return null;
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return t / DAY_MS;
}

export function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** "gg/mm/aaaa". */
export function formatDay(day: number): string {
  const [y, m, d] = dayToIso(day).split('-');
  return `${d}/${m}/${y}`;
}

const yearOf = (day: number): number => new Date(day * DAY_MS).getUTCFullYear();
const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const firstDayOfYear = (y: number): number => Date.UTC(y, 0, 1) / DAY_MS;

/** Giorno + N anni; il 29 febbraio in un anno non bisestile diventa il 28. */
export function addYears(day: number, years: number): number {
  const d = new Date(day * DAY_MS);
  const y = d.getUTCFullYear() + years;
  const t = Date.UTC(y, d.getUTCMonth(), d.getUTCDate());
  if (new Date(t).getUTCMonth() !== d.getUTCMonth()) return Date.UTC(y, d.getUTCMonth() + 1, 0) / DAY_MS;
  return t / DAY_MS;
}

// ---- Sanzione ----

function withinLimit(limit: RavLimit, dueDay: number, payDay: number): boolean {
  if (limit === null) return true;
  if ('days' in limit) return payDay - dueDay <= limit.days;
  return payDay <= addYears(dueDay, limit.years);
}

/** Tipo di ravvedimento che corrisponde ai giorni di ritardo (payDay > dueDay). */
export function autoTier(dueDay: number, payDay: number): RavTier {
  const tiers = tiersFor(dueDay);
  return tiers.find((t) => withinLimit(t.limit, dueDay, payDay)) ?? tiers[tiers.length - 1];
}

/** Sanzione in centesimi, arrotondata al centesimo. */
export function sanctionCents(amount: number, bp: number): number {
  return roundDiv(amount * bp, 10000);
}

// ---- Interessi ----

export interface RavPeriod {
  /** Primo giorno del periodo (il primo periodo parte sempre dal giorno dopo la scadenza). */
  startDay: number;
  /** Tasso legale annuo in punti base. */
  rateBp: number;
}

export interface InterestRow {
  startDay: number;
  endDay: number;
  days: number;
  rateBp: number;
  cents: number;
}

/**
 * Interessi di un periodo: importo × tasso × giorni / giorni dell'anno (365 o 366 secondo l'anno
 * di calendario di ciascun giorno). Calcolo con interi grandi, arrotondato una sola volta al centesimo.
 */
export function periodInterest(amount: number, rateBp: number, startDay: number, endDay: number): number {
  const L = 365n * 366n;
  let num = 0n;
  let day = startDay;
  while (day <= endDay) {
    const y = yearOf(day);
    const segEnd = Math.min(endDay, firstDayOfYear(y + 1) - 1);
    const segDays = BigInt(segEnd - day + 1);
    const scale = isLeap(y) ? 365n : 366n; // L / giorni dell'anno
    num += BigInt(amount) * BigInt(rateBp) * segDays * scale;
    day = segEnd + 1;
  }
  const den = 10000n * L;
  return Number((2n * num + den) / (2n * den));
}

/** I periodi devono partire in ordine stretto e non oltre il giorno del pagamento. */
export function periodsValid(periods: readonly RavPeriod[], payDay: number): boolean {
  return periods.length > 0 && periods.every((p, i) => p.startDay <= payDay && (i === 0 || p.startDay > periods[i - 1].startDay));
}

export function computeInterest(amount: number, periods: readonly RavPeriod[], payDay: number): InterestRow[] {
  return periods.map((p, i) => {
    const endDay = i + 1 < periods.length ? periods[i + 1].startDay - 1 : payDay;
    return {
      startDay: p.startDay,
      endDay,
      days: endDay - p.startDay + 1,
      rateBp: p.rateBp,
      cents: periodInterest(amount, p.rateBp, p.startDay, endDay),
    };
  });
}

// ---- Calcolo complessivo ----

export interface RavInput {
  amount: number;
  dueDay: number;
  payDay: number;
  choice: RavTierChoice;
  /** Sanzione libera in punti base, usata solo con la scelta «custom». */
  customBp: number;
  /** Periodi con il tasso legale; il primo parte da dueDay + 1. Vuoto o non valido: niente interessi. */
  periods: readonly RavPeriod[];
}

export type RavError = 'amount' | 'notLate';

export interface RavResult {
  daysLate: number;
  /** Disciplina delle sanzioni applicata, secondo la data di scadenza. */
  regime: RavRegime;
  /** Tipo applicato (null con la sanzione libera). */
  tier: RavTier | null;
  /** Il tipo scelto a mano non è quello che corrisponde ai giorni di ritardo. */
  mismatch: boolean;
  sanctionBp: number;
  sanction: number;
  /** null se mancano i tassi o i periodi non sono validi. */
  interestRows: InterestRow[] | null;
  interest: number | null;
  /** Tributo + sanzione + interessi (null senza interessi). */
  total: number | null;
}

export function computeRavvedimento(i: RavInput): RavResult | RavError {
  if (!Number.isSafeInteger(i.amount) || i.amount <= 0 || i.amount > MAX_AMOUNT_CENTS) return 'amount';
  const daysLate = i.payDay - i.dueDay;
  if (daysLate <= 0) return 'notLate';
  const auto = autoTier(i.dueDay, i.payDay);
  let tier: RavTier | null;
  if (i.choice === 'custom') tier = null;
  else if (i.choice === 'auto') tier = auto;
  else tier = tiersFor(i.dueDay).find((t) => t.id === i.choice) ?? auto;
  const sanctionBp = tier === null ? i.customBp : tierBp(tier, daysLate);
  const sanction =
    tier === null ? sanctionCents(i.amount, i.customBp) : roundDiv(i.amount * tier.num * (tier.perDay ? daysLate : 1), tier.den);
  const periods = i.periods.length ? [{ ...i.periods[0], startDay: i.dueDay + 1 }, ...i.periods.slice(1)] : [];
  const rows = periodsValid(periods, i.payDay) ? computeInterest(i.amount, periods, i.payDay) : null;
  const interest = rows ? rows.reduce((s, r) => s + r.cents, 0) : null;
  return {
    daysLate,
    regime: regimeFor(i.dueDay),
    tier,
    mismatch: tier !== null && i.choice !== 'auto' && tier.id !== auto.id,
    sanctionBp,
    sanction,
    interestRows: rows,
    interest,
    total: interest === null ? null : i.amount + sanction + interest,
  };
}
