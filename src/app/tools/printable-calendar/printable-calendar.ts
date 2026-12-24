// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_YEAR, MIN_YEAR, fromDayNo, nationalHolidays, toDayNo, weekday, type DayNo } from '../calcolo-giorni-lavorativi/workdays';

/** Calendario da stampare: modello puro (mesi, settimane, giorni, festività ed eventi). */

export const SCOPES = ['month', 'months', 'year'] as const;
export type Scope = (typeof SCOPES)[number];
export const WEEK_STARTS = ['mon', 'sun'] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];
export const FORMATS = ['a4', 'a3'] as const;
export type Format = (typeof FORMATS)[number];
export const ORIENTATIONS = ['landscape', 'portrait'] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

export const MAX_EVENTS = 500;
export const MAX_EVENT_LENGTH = 100;
export { MIN_YEAR, MAX_YEAR };

export interface CalendarOptions {
  scope: Scope;
  year: number;
  /** 1-12; usato solo con `scope: 'month'`. */
  month: number;
  weekStart: WeekStart;
  weekNumbers: boolean;
  holidays: boolean;
}

export interface CalendarEvent {
  /** null: si ripete ogni anno. */
  year: number | null;
  month: number;
  day: number;
  text: string;
}

export type EventErrorCode = 'format' | 'date' | 'long' | 'many';
export interface EventError {
  line: number;
  code: EventErrorCode;
}

const ISO_LINE = /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(.+)$/;
const DMY_LINE = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?\s+(.+)$/;

/** Giorni del mese; per gli eventi senza anno febbraio ne ha 29. */
function monthLength(year: number | null, month: number): number {
  const y = year ?? 2000;
  return toDayNo(month === 12 ? y + 1 : y, (month % 12) + 1, 1) - toDayNo(y, month, 1);
}

/** Un evento per riga: `AAAA-MM-GG testo`, `GG/MM/AAAA testo` oppure `GG/MM testo` (ogni anno). */
export function parseEvents(source: string): { events: CalendarEvent[]; errors: EventError[] } {
  const events: CalendarEvent[] = [];
  const errors: EventError[] = [];
  const lines = source.split(/\r\n?|\n/);
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i].trim();
    if (!row) continue;
    const line = i + 1;
    if (events.length >= MAX_EVENTS) {
      errors.push({ line, code: 'many' });
      break;
    }
    const iso = ISO_LINE.exec(row);
    const dmy = iso ? null : DMY_LINE.exec(row);
    if (!iso && !dmy) {
      errors.push({ line, code: 'format' });
      continue;
    }
    const year = iso ? Number(iso[1]) : dmy![3] ? Number(dmy![3]) : null;
    const month = Number(iso ? iso[2] : dmy![2]);
    const day = Number(iso ? iso[3] : dmy![1]);
    const text = (iso ? iso[4] : dmy![4]).trim();
    const yearOk = year === null || (year >= MIN_YEAR && year <= MAX_YEAR);
    if (!yearOk || month < 1 || month > 12 || day < 1 || day > monthLength(year, month)) errors.push({ line, code: 'date' });
    else if (text.length > MAX_EVENT_LENGTH) errors.push({ line, code: 'long' });
    else events.push({ year, month, day, text });
  }
  return { events, errors };
}

/** Numero di settimana ISO 8601: la settimana (lunedì-domenica) appartiene all'anno del suo giovedì. */
export function isoWeek(day: DayNo): number {
  const thursday = day - ((weekday(day) + 6) % 7) + 3;
  return Math.floor((thursday - toDayNo(fromDayNo(thursday).y, 1, 1)) / 7) + 1;
}

const HOLIDAYS_EN: Record<string, string> = {
  Capodanno: "New Year's Day",
  Epifania: 'Epiphany',
  'Festa della Liberazione': 'Liberation Day',
  'Festa del Lavoro': 'Labour Day',
  'Festa della Repubblica': 'Republic Day',
  'Assunzione (Ferragosto)': 'Assumption (Ferragosto)',
  Ognissanti: "All Saints' Day",
  'Immacolata Concezione': 'Immaculate Conception',
  Natale: 'Christmas Day',
  'Santo Stefano': "St Stephen's Day",
  "San Francesco d'Assisi": 'St Francis of Assisi',
  Pasqua: 'Easter Sunday',
  "Lunedì dell'Angelo": 'Easter Monday',
};

export interface Day {
  d: number;
  /** 0 = domenica. */
  weekday: number;
  holiday: string;
  events: string[];
}
export interface Week {
  number: number;
  /** Sette caselle; null fuori dal mese. */
  days: (Day | null)[];
}
export interface Month {
  year: number;
  month: number;
  weeks: Week[];
}

export function buildMonth(year: number, month: number, o: Pick<CalendarOptions, 'weekStart' | 'holidays'>, events: readonly CalendarEvent[], lang: 'it' | 'en'): Month {
  const holidays = new Map<DayNo, string>();
  if (o.holidays) for (const h of nationalHolidays(year)) holidays.set(h.day, lang === 'en' ? (HOLIDAYS_EN[h.name] ?? h.name) : h.name);
  const first = toDayNo(year, month, 1);
  const length = monthLength(year, month);
  const startDay = o.weekStart === 'mon' ? 1 : 0;
  const lead = (weekday(first) - startDay + 7) % 7;
  const weeks: Week[] = [];
  for (let row = 0; row * 7 < lead + length; row++) {
    const rowStart = first - lead + row * 7;
    const days: (Day | null)[] = [];
    for (let col = 0; col < 7; col++) {
      const d = row * 7 + col - lead + 1;
      if (d < 1 || d > length) {
        days.push(null);
        continue;
      }
      days.push({
        d,
        weekday: weekday(rowStart + col),
        holiday: holidays.get(rowStart + col) ?? '',
        events: events.filter((e) => e.month === month && e.day === d && (e.year === null || e.year === year)).map((e) => e.text),
      });
    }
    // con inizio domenica il numero è quello del lunedì della riga
    weeks.push({ number: isoWeek(rowStart + (o.weekStart === 'mon' ? 0 : 1)), days });
  }
  return { year, month, weeks };
}

export function buildCalendar(o: CalendarOptions, events: readonly CalendarEvent[], lang: 'it' | 'en'): Month[] {
  if (!Number.isInteger(o.year) || o.year < MIN_YEAR || o.year > MAX_YEAR) return [];
  const months = o.scope === 'month' ? [o.month] : Array.from({ length: 12 }, (_, i) => i + 1);
  return months.map((m) => buildMonth(o.year, m, o, events, lang));
}

/** Ordine delle colonne: posizioni 0-6 dei giorni con lunedì = 0. */
export function columnOrder(weekStart: WeekStart): number[] {
  return weekStart === 'mon' ? [0, 1, 2, 3, 4, 5, 6] : [6, 0, 1, 2, 3, 4, 5];
}

export interface Entry {
  day: number;
  month: number;
  text: string;
  holiday: boolean;
}

/** Festività ed eventi dei mesi dati, in ordine di data. */
export function entries(months: readonly Month[]): Entry[] {
  const out: Entry[] = [];
  for (const m of months) {
    for (const w of m.weeks) {
      for (const d of w.days) {
        if (!d) continue;
        if (d.holiday) out.push({ day: d.d, month: m.month, text: d.holiday, holiday: true });
        for (const text of d.events) out.push({ day: d.d, month: m.month, text, holiday: false });
      }
    }
  }
  return out;
}

export function entryDate(e: Pick<Entry, 'day' | 'month'>): string {
  return `${String(e.day).padStart(2, '0')}/${String(e.month).padStart(2, '0')}`;
}
