// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { RATINGS, encodeBands, nearestStandard, type Color } from '../resistor-ohm-calculator/resistor-ohm-calculator';

export type LedSeries = 'E12' | 'E24';

/** Tensioni dirette tipiche (V) per colore: valori indicativi, fa fede il datasheet del LED. */
export const LED_PRESETS = {
  infrared: 1.4,
  red: 2,
  orange: 2.1,
  yellow: 2.1,
  green: 2.2,
  blue: 3.2,
  white: 3.2,
  uv: 3.4,
} as const;
export type LedColor = keyof typeof LED_PRESETS | 'custom';
export const LED_COLORS: readonly LedColor[] = [...(Object.keys(LED_PRESETS) as (keyof typeof LED_PRESETS)[]), 'custom'];

export const LIMITS = { supply: 1000, forward: 20, currentMa: 5000, count: 100 } as const;

export interface LedInput {
  supply: number;
  forward: number;
  /** Corrente per ramo, in ampere. */
  current: number;
  /** LED in serie in ogni ramo. */
  series: number;
  /** Rami in parallelo, ognuno con la propria resistenza. */
  parallel: number;
}

export interface LedResult {
  /** Tensione che resta sulla resistenza. */
  drop: number;
  exact: number;
  /** Primo valore di ciascuna serie non inferiore a quello esatto. */
  e12: number;
  e24: number;
  /** Valore della serie scelta. */
  standard: number;
  /** Corrente per ramo con il valore scelto. */
  current: number;
  /** Potenza dissipata da ciascuna resistenza. */
  power: number;
  /** Potenza nominale consigliata (almeno il doppio di quella dissipata), null oltre il taglio più grande. */
  rating: number | null;
  totalCurrent: number;
  totalPower: number;
  /** Quota della potenza assorbita che arriva ai LED (0-1). */
  efficiency: number;
  /** Colori a 4 bande con tolleranza 5%, null se il valore non si può scrivere. */
  bands: Color[] | null;
  /** Sulla resistenza resta poca tensione: la corrente cambia molto con piccole variazioni. */
  lowMargin: boolean;
}

export type LedError = 'supply' | 'forward' | 'current' | 'series' | 'parallel' | 'voltage' | 'range';

/** Toglie il rumore della virgola mobile (12 − 3 × 3,2 → 2,4). */
const clean = (n: number) => Number(n.toPrecision(12));

const within = (n: number, max: number) => n > 0 && n <= max;
const count = (n: number) => Number.isInteger(n) && n >= 1 && n <= LIMITS.count;

/** LED in serie che l'alimentazione può accendere (serve un po' di tensione anche per la resistenza). */
export function maxInSeries(supply: number, forward: number): number {
  if (!(supply > 0) || !(forward > 0)) return 0;
  return Math.max(0, Math.ceil(clean(supply / forward)) - 1);
}

export function computeLed(input: LedInput, eseries: LedSeries): { ok: true; result: LedResult } | { ok: false; error: LedError } {
  const { supply, forward, current, series, parallel } = input;
  if (!within(supply, LIMITS.supply)) return { ok: false, error: 'supply' };
  if (!within(forward, LIMITS.forward)) return { ok: false, error: 'forward' };
  if (!within(current, LIMITS.currentMa / 1000)) return { ok: false, error: 'current' };
  if (!count(series)) return { ok: false, error: 'series' };
  if (!count(parallel)) return { ok: false, error: 'parallel' };
  const drop = clean(supply - forward * series);
  if (drop <= 0) return { ok: false, error: 'voltage' };
  const exact = clean(drop / current);
  const e12 = nearestStandard(exact, 'E12')?.above;
  const e24 = nearestStandard(exact, 'E24')?.above;
  if (e12 === undefined || e24 === undefined) return { ok: false, error: 'range' };
  const standard = eseries === 'E12' ? e12 : e24;
  const real = drop / standard;
  const power = drop * real;
  const totalCurrent = real * parallel;
  const bands = encodeBands(standard, 4, 'gold', 'brown');
  return {
    ok: true,
    result: {
      drop,
      exact,
      e12,
      e24,
      standard,
      current: real,
      power,
      rating: RATINGS.find((w) => w >= 2 * power) ?? null,
      totalCurrent,
      totalPower: supply * totalCurrent,
      efficiency: (forward * series) / supply,
      bands: bands.ok ? bands.colors : null,
      lowMargin: drop < supply * 0.1,
    },
  };
}
