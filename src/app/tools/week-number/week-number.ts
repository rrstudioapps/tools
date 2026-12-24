// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Date solo-giorno: sempre millisecondi alla mezzanotte UTC, calendario gregoriano. */
const DAY = 86_400_000;
/** Il calendario gregoriano parte dal 15 ottobre 1582: si accettano gli anni interi successivi. */
export const MIN_YEAR = 1583;
export const MAX_YEAR = 9999;

export type System = 'iso' | 'us';

export interface Week {
  year: number;
  week: number;
  /** ISO: 1 = lunedì … 7 = domenica; USA: 1 = domenica … 7 = sabato. */
  day: number;
}

export function utc(year: number, month: number, day: number): number {
  return new Date(0).setUTCFullYear(year, month - 1, day);
}

export function validYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR;
}

/** "AAAA-MM-GG" (il formato di input type=date). null se non è una data esistente fra gli anni ammessi. */
export function parseDate(text: string): number | null {
  const m = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = utc(y, mo, d);
  const date = new Date(t);
  return validYear(y) && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? t : null;
}

export function toInputDate(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

const yearOf = (t: number): number => new Date(t).getUTCFullYear();

export function dayOfYear(t: number): number {
  return (t - utc(yearOf(t), 1, 1)) / DAY + 1;
}

export function daysInYear(year: number): number {
  return (utc(year + 1, 1, 1) - utc(year, 1, 1)) / DAY;
}

/** ISO 8601: la settimana va da lunedì a domenica e appartiene all'anno del suo giovedì. */
export function isoWeek(t: number): Week {
  const day = new Date(t).getUTCDay() || 7;
  const thursday = t + (4 - day) * DAY;
  return { year: yearOf(thursday), week: Math.floor((dayOfYear(thursday) - 1) / 7) + 1, day };
}

/** Uso statunitense: settimane da domenica a sabato, la 1 è quella che contiene il 1° gennaio (l'anno resta quello civile). */
export function usWeek(t: number): Week {
  const year = yearOf(t);
  const offset = new Date(utc(year, 1, 1)).getUTCDay();
  return { year, week: Math.floor((dayOfYear(t) - 1 + offset) / 7) + 1, day: new Date(t).getUTCDay() + 1 };
}

export function weeksInYear(year: number, system: System): number {
  // il 28 dicembre è sempre nell'ultima settimana ISO
  return system === 'iso' ? isoWeek(utc(year, 12, 28)).week : usWeek(utc(year, 12, 31)).week;
}

export interface Range {
  week: number;
  start: number;
  end: number;
}

/**
 * Primo e ultimo giorno di una settimana. Nel sistema USA la prima e l'ultima sono tagliate al 1° gennaio e al 31 dicembre,
 * perché gli altri giorni hanno il numero dell'anno vicino. null se anno o settimana non esistono.
 */
export function weekRange(year: number, week: number, system: System): Range | null {
  if (!validYear(year) || !Number.isInteger(week) || week < 1 || week > weeksInYear(year, system)) return null;
  // ISO: il 4 gennaio è sempre nella settimana 1
  const anchor = utc(year, 1, system === 'iso' ? 4 : 1);
  const back = system === 'iso' ? (new Date(anchor).getUTCDay() || 7) - 1 : new Date(anchor).getUTCDay();
  const start = anchor + ((week - 1) * 7 - back) * DAY;
  const end = start + 6 * DAY;
  if (system === 'iso') return { week, start, end };
  return { week, start: Math.max(start, utc(year, 1, 1)), end: Math.min(end, utc(year, 12, 31)) };
}

export function yearWeeks(year: number, system: System): Range[] {
  if (!validYear(year)) return [];
  return Array.from({ length: weeksInYear(year, system) }, (_, i) => weekRange(year, i + 1, system)!);
}

export interface Julian {
  /** Numero del giorno giuliano (a mezzogiorno UT). */
  jdn: number;
  /** Data giuliana alle 00:00 UT. */
  jd: number;
  /** Data giuliana modificata (JD − 2400000,5). */
  mjd: number;
  /** Formato "giuliano" AADDD: due cifre dell'anno e tre del giorno dell'anno. */
  ordinal: string;
}

export function julian(t: number): Julian {
  const jdn = t / DAY + 2_440_588;
  const ordinal = String(yearOf(t) % 100).padStart(2, '0') + String(dayOfYear(t)).padStart(3, '0');
  return { jdn, jd: jdn - 0.5, mjd: jdn - 2_400_001, ordinal };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Scrittura ISO 8601 della settimana: 2026-W52-4. */
export function isoLabel(w: Week): string {
  return `${w.year}-W${pad2(w.week)}-${w.day}`;
}
