// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Zone di frequenza cardiaca e massimale (1RM). Logica pura, senza DOM e senza Angular.
 * Nei campi: null = vuoto, NaN = testo che non è un numero.
 */

export type HrFormula = 'tanaka' | 'fox';
export type ZoneMethod = 'max' | 'karvonen';
export type RmFormula = 'avg' | 'epley' | 'brzycki';

export const AGE_MIN = 10;
export const AGE_MAX = 100;
export const HR_MAX_MIN = 100;
export const HR_MAX_MAX = 230;
export const HR_REST_MIN = 30;
export const HR_REST_MAX = 120;
export const WEIGHT_MAX = 1000;
/** Oltre queste ripetizioni le formule del massimale non sono più utilizzabili. */
export const REPS_MAX = 15;
/** Oltre queste ripetizioni la stima è meno affidabile. */
export const REPS_RELIABLE = 10;

export const LOAD_STEPS = [0.5, 1, 2.5, 5] as const;
export const LOAD_PERCENTS = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50] as const;
const ZONE_BOUNDS = [50, 60, 70, 80, 90, 100] as const;

/** Frequenza massima stimata dall'età: Tanaka (208 − 0,7 × età) oppure 220 − età. */
export function maxHrFromAge(age: number, formula: HrFormula): number {
  return Math.round(formula === 'tanaka' ? 208 - 0.7 * age : 220 - age);
}

export interface HrInput {
  age: number | null;
  /** Massima misurata: se indicata, età e formula non servono. */
  maxHr: number | null;
  restHr: number | null;
  formula: HrFormula;
  method: ZoneMethod;
}

export interface Zone {
  n: number;
  lowPct: number;
  highPct: number;
  from: number;
  to: number;
}

export type HrError = 'age' | 'max' | 'rest' | 'restMissing' | 'restHigh';
export type HrOutcome = { ok: true; maxHr: number; measured: boolean; zones: Zone[] } | { ok: false; error: HrError };

const inRange = (v: number, min: number, max: number): boolean => Number.isFinite(v) && v >= min && v <= max;

/** null se non ci sono ancora né età né frequenza massima. */
export function computeZones(input: HrInput): HrOutcome | null {
  const { age, maxHr, restHr, formula, method } = input;
  if (age === null && maxHr === null) return null;
  const fail = (error: HrError): HrOutcome => ({ ok: false, error });
  let max: number;
  if (maxHr !== null) {
    if (!inRange(maxHr, HR_MAX_MIN, HR_MAX_MAX)) return fail('max');
    max = Math.round(maxHr);
  } else {
    if (age === null || !inRange(age, AGE_MIN, AGE_MAX)) return fail('age');
    max = maxHrFromAge(age, formula);
  }
  let base = 0;
  if (method === 'karvonen') {
    if (restHr === null) return fail('restMissing');
    if (!inRange(restHr, HR_REST_MIN, HR_REST_MAX)) return fail('rest');
    base = Math.round(restHr);
    if (base >= max) return fail('restHigh');
  }
  // Karvonen: riposo + percentuale × riserva; con %FCmax la base è zero. Moltiplico prima di dividere (interi esatti).
  const bpm = (pct: number) => Math.round((base * 100 + (max - base) * pct) / 100);
  const zones = ZONE_BOUNDS.slice(0, -1).map((low, i) => ({
    n: i + 1,
    lowPct: low,
    highPct: ZONE_BOUNDS[i + 1],
    from: bpm(low),
    to: bpm(ZONE_BOUNDS[i + 1]),
  }));
  return { ok: true, maxHr: max, measured: maxHr !== null, zones };
}

/** Epley: peso × (1 + ripetizioni / 30). Con una ripetizione il massimale è il peso stesso. */
export function epley(weight: number, reps: number): number {
  return reps === 1 ? weight : (weight * (30 + reps)) / 30;
}

/** Brzycki: peso × 36 / (37 − ripetizioni). */
export function brzycki(weight: number, reps: number): number {
  return (weight * 36) / (37 - reps);
}

export type RmError = 'weight' | 'reps';
export type RmOutcome = { ok: true; epley: number; brzycki: number; chosen: number; reps: number } | { ok: false; error: RmError };

/** null se peso o ripetizioni sono ancora vuoti. */
export function computeRm(weight: number | null, reps: number | null, formula: RmFormula): RmOutcome | null {
  if (weight !== null && !(inRange(weight, 0, WEIGHT_MAX) && weight > 0)) return { ok: false, error: 'weight' };
  if (reps !== null && !(Number.isInteger(reps) && inRange(reps, 1, REPS_MAX))) return { ok: false, error: 'reps' };
  if (weight === null || reps === null) return null;
  const e = epley(weight, reps);
  const b = brzycki(weight, reps);
  return { ok: true, epley: e, brzycki: b, chosen: formula === 'epley' ? e : formula === 'brzycki' ? b : (e + b) / 2, reps };
}

export interface Load {
  pct: number;
  /** Carico esatto. */
  exact: number;
  /** Carico arrotondato al passo scelto. */
  rounded: number;
}

export function loadTable(rm: number, step: number): Load[] {
  return LOAD_PERCENTS.map((pct) => {
    const exact = (rm * pct) / 100;
    // il margine evita che 82,4999999 (errore binario) venga arrotondato per difetto
    return { pct, exact, rounded: Math.round(exact / step + 1e-9) * step };
  });
}
