// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Alba, tramonto, crepuscoli e mezzogiorno solare con le formule del calcolatore solare NOAA
 * (derivate da Meeus, «Astronomical Algorithms»). Longitudine positiva a est, istanti in millisecondi UTC.
 */
import { partsInZone } from '../timezone-converter/timezones';

export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;

const DAY = 86_400_000;
const RAD = Math.PI / 180;

/** Distanza zenitale del centro del Sole per ogni evento (per alba e tramonto: rifrazione e semidiametro). */
export const ZENITHS = { sun: 90.833, civil: 96, nautical: 102, astronomical: 108 } as const;
export type TwilightKind = keyof typeof ZENITHS;
export const KINDS = Object.keys(ZENITHS) as TwilightKind[];

export interface YMD {
  y: number;
  m: number;
  d: number;
}

/** "2026-06-21" → parti; null se la data non esiste o è fuori dall'intervallo ammesso. */
export function parseDate(text: string): YMD | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < MIN_YEAR || y > MAX_YEAR) return null;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? { y, m: mo, d } : null;
}

export function formatDate({ y, m, d }: YMD): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Declinazione (gradi) ed equazione del tempo (minuti) nell'istante dato. */
export function solarPosition(ms: number): { declination: number; eqTime: number } {
  const t = (ms / DAY + 2440587.5 - 2451545) / 36525;
  const l0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const m = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * RAD;
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const c =
    Math.sin(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * m) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * m) * 0.000289;
  const omega = (125.04 - 1934.136 * t) * RAD;
  const lambda = (l0 + c - 0.00569 - 0.00478 * Math.sin(omega)) * RAD;
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * RAD;
  const y = Math.tan(eps / 2) ** 2;
  const l = l0 * RAD;
  const eq =
    y * Math.sin(2 * l) -
    2 * e * Math.sin(m) +
    4 * e * y * Math.sin(m) * Math.cos(2 * l) -
    0.5 * y * y * Math.sin(4 * l) -
    1.25 * e * e * Math.sin(2 * m);
  return { declination: Math.asin(Math.sin(eps) * Math.sin(lambda)) / RAD, eqTime: (4 * eq) / RAD };
}

/** Coseno dell'angolo orario: oltre 1 il Sole resta sempre sotto quella quota, sotto −1 sempre sopra. */
function cosHourAngle(lat: number, declination: number, zenith: number): number {
  return (
    (Math.cos(zenith * RAD) - Math.sin(lat * RAD) * Math.sin(declination * RAD)) /
    (Math.cos(lat * RAD) * Math.cos(declination * RAD))
  );
}

/** Istante del mattino (side = 1) o della sera (side = −1), raffinato sulla posizione del Sole a quell'ora. */
function eventTime(base: number, noon: number, lat: number, lon: number, zenith: number, side: 1 | -1): number | null {
  let t = noon;
  for (let i = 0; i < 3; i++) {
    const p = solarPosition(t);
    const cos = cosHourAngle(lat, p.declination, zenith);
    if (cos > 1 || cos < -1) return null;
    const h = Math.acos(cos) / RAD;
    t = base + (720 - 4 * (lon + side * h) - p.eqTime) * 60_000;
  }
  return t;
}

function solarNoon(base: number, lon: number): number {
  let t = base + (720 - 4 * lon) * 60_000;
  for (let i = 0; i < 2; i++) t = base + (720 - 4 * lon - solarPosition(t).eqTime) * 60_000;
  return t;
}

export interface Crossing {
  /** 'up' = il Sole resta sempre sopra la quota, 'down' = sempre sotto. */
  state: 'normal' | 'up' | 'down';
  /** Istante del mattino e della sera; null se quel giorno non avviene. */
  rise: number | null;
  set: number | null;
}

export interface SunDay {
  date: YMD;
  noon: number;
  events: Record<TwilightKind, Crossing>;
  /** Minuti di Sole sopra l'orizzonte: 0 nella notte polare, 1440 con il sole di mezzanotte. */
  dayMinutes: number;
}

/**
 * Eventi del giorno civile `date` nel fuso `zone` (quello in cui cade il mezzogiorno solare).
 * Vicino alla linea del cambio di data il giorno UTC di partenza può essere quello prima o dopo.
 */
export function sunDay(date: YMD, lat: number, lon: number, zone: string): SunDay {
  const wanted = Date.UTC(date.y, date.m - 1, date.d);
  let base = wanted;
  let noon = solarNoon(base, lon);
  const local = partsInZone(noon, zone);
  const shift = Date.UTC(local.y, local.m - 1, local.d) - wanted;
  if (shift !== 0) {
    base -= shift;
    noon = solarNoon(base, lon);
  }
  const declination = solarPosition(noon).declination;
  const events = {} as Record<TwilightKind, Crossing>;
  for (const kind of KINDS) {
    const zenith = ZENITHS[kind];
    const cos = cosHourAngle(lat, declination, zenith);
    const state = cos > 1 ? 'down' : cos < -1 ? 'up' : 'normal';
    events[kind] =
      state === 'normal'
        ? { state, rise: eventTime(base, noon, lat, lon, zenith, 1), set: eventTime(base, noon, lat, lon, zenith, -1) }
        : { state, rise: null, set: null };
  }
  const sun = events.sun;
  let dayMinutes: number;
  if (sun.state !== 'normal') dayMinutes = sun.state === 'up' ? 1440 : 0;
  else if (sun.rise !== null && sun.set !== null) dayMinutes = (sun.set - sun.rise) / 60_000;
  else dayMinutes = (8 * Math.acos(cosHourAngle(lat, declination, ZENITHS.sun))) / RAD;
  return { date, noon, events, dayMinutes };
}

export function sunMonth(y: number, m: number, lat: number, lon: number, zone: string): SunDay[] {
  return Array.from({ length: daysInMonth(y, m) }, (_, i) => sunDay({ y, m, d: i + 1 }, lat, lon, zone));
}

/** Ora locale "HH:MM" arrotondata al minuto; "+1"/"−1" se cade nel giorno dopo o prima di `date`. */
export function formatClock(ms: number | null, zone: string, date: YMD): string {
  if (ms === null) return '—';
  const p = partsInZone(Math.round(ms / 60_000) * 60_000, zone);
  const diff = Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(date.y, date.m - 1, date.d)) / DAY);
  const clock = `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
  return diff === 0 ? clock : `${clock} (${diff > 0 ? '+' : '−'}${Math.abs(diff)})`;
}

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')} min`;
}

/** CSV con separatore dato; le celle non contengono mai il separatore né virgolette. */
export function toCsv(rows: readonly (readonly string[])[], separator: ';' | ','): string {
  return rows.map((r) => r.join(separator)).join('\r\n') + '\r\n';
}
