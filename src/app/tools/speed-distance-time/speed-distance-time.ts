// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';

/** Metri per unità di distanza. */
export const DISTANCE_UNITS = { km: 1000, m: 1, mi: 1609.344, nmi: 1852 } as const;
export type DistanceUnit = keyof typeof DISTANCE_UNITS;

/** Metri al secondo per unità di velocità; il passo (min/km) è il reciproco e si tratta a parte. */
const FACTORS = { kmh: 1 / 3.6, ms: 1, mph: 1609.344 / 3600, kn: 1852 / 3600 } as const;
export const SPEED_UNITS = ['kmh', 'ms', 'mph', 'kn', 'minkm'] as const;
export type SpeedUnit = (typeof SPEED_UNITS)[number];

export const toMs = (value: number, unit: SpeedUnit): number => (unit === 'minkm' ? 1000 / (value * 60) : value * FACTORS[unit]);
/** Da m/s all'unità; per il passo il risultato è in minuti decimali per km. */
export const fromMs = (ms: number, unit: SpeedUnit): number => (unit === 'minkm' ? 1000 / ms / 60 : ms / FACTORS[unit]);

/** Velocità scritta dall'utente → m/s; il passo si può scrivere «5:30». null se non è positiva. */
export function parseSpeed(text: string, unit: SpeedUnit, lang: 'it' | 'en'): number | null {
  let value: number | null;
  const pace = unit === 'minkm' ? text.trim().match(/^(\d{1,4}):([0-5]\d)$/) : null;
  if (pace) value = Number(pace[1]) + Number(pace[2]) / 60;
  else value = parseDecimal(text, lang);
  if (value === null || value <= 0 || value > 1e7) return null;
  return toMs(value, unit);
}

/** Ore, minuti e secondi (vuoto = 0) → secondi. null se un campo non è valido o il totale è zero. */
export function parseTime(hours: string, minutes: string, seconds: string, lang: 'it' | 'en'): number | null {
  let total = 0;
  for (const [text, factor] of [[hours, 3600], [minutes, 60], [seconds, 1]] as const) {
    if (text.trim() === '') continue;
    const n = parseDecimal(text, lang);
    if (n === null || n < 0 || n > 1e6) return null;
    total += n * factor;
  }
  return total > 0 ? total : null;
}

/** «1:05:09». */
export function formatClock(seconds: number): string {
  const t = Math.round(seconds);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(t / 3600)}:${two(Math.floor((t % 3600) / 60))}:${two(t % 60)}`;
}

/** Passo in minuti decimali → «5:30». */
export function formatPace(minutes: number): string {
  const t = Math.round(minutes * 60);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

export interface Arrival {
  time: string;
  /** Giorni dopo la partenza. */
  days: number;
}

/** `departure` è «HH:MM»; null se non è un orario. */
export function arrival(departure: string, seconds: number): Arrival | null {
  const m = departure.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  const total = Number(m[1]) * 60 + Number(m[2]) + Math.round(seconds / 60);
  const two = (n: number) => String(n).padStart(2, '0');
  return { time: `${two(Math.floor(total / 60) % 24)}:${two(total % 60)}`, days: Math.floor(total / 1440) };
}

export interface Stage {
  /** Metri. */
  distance: number;
  /** Metri al secondo. */
  speed: number;
  /** Sosta dopo la tappa, in secondi. */
  stop: number;
}

export interface Trip {
  distance: number;
  moving: number;
  stopped: number;
  total: number;
  /** Medie in m/s: distanza totale diviso tempo totale, mai la media delle velocità. */
  movingAverage: number;
  overallAverage: number;
}

export function trip(stages: readonly Stage[]): Trip | null {
  if (stages.length === 0) return null;
  const distance = stages.reduce((s, x) => s + x.distance, 0);
  const moving = stages.reduce((s, x) => s + x.distance / x.speed, 0);
  const stopped = stages.reduce((s, x) => s + x.stop, 0);
  const total = moving + stopped;
  return { distance, moving, stopped, total, movingAverage: distance / moving, overallAverage: distance / total };
}
