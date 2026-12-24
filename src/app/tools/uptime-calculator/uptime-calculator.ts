// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Disponibilità e fermo consentito. Logica pura. La disponibilità è trattata come «indisponibilità» q (0..1),
 * che conserva la precisione con molti nove. Anno = 365,25 giorni, mese = anno/12, trimestre = anno/4.
 */

const DAY = 86_400;
const YEAR = 365.25 * DAY;

export const PERIODS = { day: DAY, week: 7 * DAY, month: YEAR / 12, quarter: YEAR / 4, year: YEAR } as const;
export type Period = keyof typeof PERIODS;
export const PERIOD_IDS = Object.keys(PERIODS) as Period[];

export const DOWN_UNITS = { s: 1, min: 60, h: 3600, d: DAY } as const;
export type DownUnit = keyof typeof DOWN_UNITS;

/** Secondi di fermo consentiti nel periodo. */
export function downtimeSeconds(unavailability: number, period: Period): number {
  return unavailability * PERIODS[period];
}

/** Indisponibilità a partire dalla percentuale di disponibilità (0..100). */
export function fromPercent(percent: number): number | null {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  // 12 cifre significative: 100 - 99,9 non deve lasciare rumore di virgola mobile
  return Number(((100 - percent) / 100).toPrecision(12));
}

/** Indisponibilità a partire dal fermo (secondi) in un periodo; null se negativo o più lungo del periodo. */
export function fromDowntime(seconds: number, period: Period): number | null {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > PERIODS[period]) return null;
  return seconds / PERIODS[period];
}

/** Numero di «nove» (99,9% → 3); null se la disponibilità è il 100% o sotto il 90%. */
export function nines(unavailability: number): number | null {
  if (unavailability <= 0) return null;
  const n = Math.floor(-Math.log10(unavailability) + 1e-9);
  return n >= 1 ? n : null;
}

export interface Duration {
  d: number;
  h: number;
  min: number;
  s: number;
}

/** Secondi (arrotondati all'intero) in giorni, ore, minuti e secondi. */
export function splitDuration(seconds: number): Duration {
  const t = Math.round(seconds);
  return { d: Math.floor(t / DAY), h: Math.floor((t % DAY) / 3600), min: Math.floor((t % 3600) / 60), s: t % 60 };
}

// ---------- servizi in serie e in parallelo ----------

export const MAX_COMPONENTS = 100;
export const MAX_REPLICAS = 100;

export interface Component {
  name: string;
  /** Indisponibilità di una sola copia. */
  single: number;
  replicas: number;
  /** Indisponibilità del componente con le sue copie in parallelo. */
  unavailability: number;
}

export interface ParsedComponents {
  components: Component[];
  /** Numeri di riga (da 1) non leggibili. */
  bad: number[];
  tooMany: boolean;
}

/**
 * Una riga per componente: «nome 99,9» oppure «nome: 99.95% x2» (due copie in parallelo); il nome è facoltativo.
 * `parse` converte il numero secondo la lingua.
 */
export function parseComponents(text: string, parse: (s: string) => number | null): ParsedComponents {
  const out: ParsedComponents = { components: [], bad: [], tooMany: false };
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '') continue;
    if (out.components.length + out.bad.length >= MAX_COMPONENTS) return { components: [], bad: [], tooMany: true };
    const m = /^(?:(.*?)(?:\s*[:=]\s*|\s+))?(\d+(?:[.,]\d+)?)\s*%?(?:\s+[x×]\s*(\d{1,3}))?$/i.exec(line);
    const value = m ? parse(m[2]) : null;
    const q = value === null ? null : fromPercent(value);
    const replicas = m?.[3] ? Number(m[3]) : 1;
    if (!m || q === null || replicas < 1 || replicas > MAX_REPLICAS) out.bad.push(i + 1);
    else out.components.push({ name: (m[1] ?? '').slice(0, 60), single: q, replicas, unavailability: q ** replicas });
  }
  return out;
}

export type Topology = 'series' | 'parallel';

/**
 * Indisponibilità complessiva, con guasti indipendenti. Serie: serve che tutti funzionino (1 − Π(1 − q));
 * parallelo: ne basta uno (Π q).
 */
export function combine(unavailabilities: readonly number[], topology: Topology): number {
  if (topology === 'parallel') return unavailabilities.reduce((p, q) => p * q, 1);
  // log1p/expm1: non perdono precisione quando le q sono piccolissime
  return -Math.expm1(unavailabilities.reduce((s, q) => s + Math.log1p(-q), 0)) || 0;
}

// ---------- budget di errore ----------

export interface Budget {
  /** Secondi di fermo consentiti nel periodo. */
  allowed: number;
  /** Secondi rimasti; negativo se il budget è sforato. */
  remaining: number;
  /** Quota consumata (1 = tutto); null se il budget è zero. */
  used: number | null;
}

export function errorBudget(unavailability: number, windowSeconds: number, spentSeconds: number): Budget {
  const allowed = unavailability * windowSeconds;
  const remaining = allowed - spentSeconds;
  // differenze sotto il millisecondo sono rumore di virgola mobile
  return { allowed, remaining: Math.abs(remaining) < 0.001 ? 0 : remaining, used: allowed > 0 ? spentSeconds / allowed : null };
}
