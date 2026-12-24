// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Logica dei turni: orari (anche oltre mezzanotte), periodo, rotazione ciclica, ore e avvisi. Date in UTC, orari «da parete». */

export const MODES = ['week', 'month'] as const;
export type Mode = (typeof MODES)[number];

export const MAX_PEOPLE = 50;
export const MAX_SHIFTS = 20;
export const MAX_PATTERN = 100;
export const MAX_CODE = 4;
export const MAX_NAME = 60;
/** Ore di riposo minimo accettate. */
export const MAX_REST = 48;

export interface ShiftInput {
  code: string;
  name: string;
  /** hh:mm */
  start: string;
  end: string;
  /** Minuti di pausa non pagata. */
  pause: string;
}

export interface Shift {
  code: string;
  name: string;
  /** Minuti dalla mezzanotte del giorno del turno; `end` supera 1440 se finisce il giorno dopo. */
  start: number;
  end: number;
  net: number;
}

export type ShiftError = 'code' | 'duplicate' | 'time' | 'pause';

const DAY = 86_400_000;

export function parseDay(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1900 || y > 2200) return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date.getTime() / DAY : null;
}

export const isoDay = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);
/** 0 = lunedì. */
export const weekdayIndex = (day: number): number => (new Date(day * DAY).getUTCDay() + 6) % 7;

/** Giorni del periodo: la settimana (da lunedì) o il mese che contiene la data. */
export function periodDays(date: string, mode: Mode): number[] {
  const day = parseDay(date);
  if (day === null) return [];
  if (mode === 'week') {
    const monday = day - weekdayIndex(day);
    return Array.from({ length: 7 }, (_, i) => monday + i);
  }
  const d = new Date(day * DAY);
  const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY;
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY;
  return Array.from({ length: next - first }, (_, i) => first + i);
}

export function parseClock(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}

export const formatClock = (minutes: number): string => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Durata in ore e minuti, es. 7:30. */
export const formatHours = (minutes: number): string => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

export function parseShifts(inputs: readonly ShiftInput[]): { shifts: Map<string, Shift>; errors: { row: number; code: ShiftError }[] } {
  const shifts = new Map<string, Shift>();
  const errors: { row: number; code: ShiftError }[] = [];
  inputs.slice(0, MAX_SHIFTS).forEach((input, i) => {
    const code = input.code.trim();
    const fail = (error: ShiftError): void => {
      errors.push({ row: i + 1, code: error });
    };
    if (!code || code.length > MAX_CODE || /[\s+,;/]/.test(code) || code === '-') return fail('code');
    const key = code.toUpperCase();
    if (shifts.has(key)) return fail('duplicate');
    const start = parseClock(input.start);
    let end = parseClock(input.end);
    if (start === null || end === null || start === end) return fail('time');
    if (end < start) end += 1440;
    const pauseText = input.pause.trim();
    const pause = pauseText === '' ? 0 : /^\d{1,4}$/.test(pauseText) ? Number(pauseText) : -1;
    if (pause < 0 || pause >= end - start) return fail('pause');
    shifts.set(key, { code, name: input.name.trim().slice(0, MAX_NAME), start, end, net: end - start - pause });
  });
  return { shifts, errors };
}

/** Un nome per riga; i doppioni (senza badare alle maiuscole) si scartano. */
export function parsePeople(text: string): { people: string[]; duplicates: string[]; tooMany: boolean } {
  const seen = new Set<string>();
  const people: string[] = [];
  const duplicates: string[] = [];
  for (const line of text.split('\n')) {
    const name = line.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) duplicates.push(name);
    else {
      seen.add(key);
      people.push(name);
    }
  }
  return { people: people.slice(0, MAX_PEOPLE), duplicates, tooMany: people.length > MAX_PEOPLE };
}

/** Celle della griglia: chiave persona+giorno → testo (uno o più codici). */
export type Grid = Readonly<Record<string, string>>;
export const cellKey = (person: string, day: number): string => `${person}\n${day}`;

const tokens = (text: string): string[] => text.split(/[\s+,;/]+/).filter(Boolean);

export function parseCell(text: string, shifts: ReadonlyMap<string, Shift>): { found: Shift[]; unknown: string[] } {
  const found: Shift[] = [];
  const unknown: string[] = [];
  for (const token of tokens(text)) {
    const shift = shifts.get(token.toUpperCase());
    if (shift) found.push(shift);
    // il trattino (o R, se non è il codice di un turno) indica il riposo
    else if (token !== '-' && token.toUpperCase() !== 'R') unknown.push(token);
  }
  return { found, unknown };
}

export const parsePattern = (text: string): string[] => text.split(/[\s,;]+/).filter(Boolean).slice(0, MAX_PATTERN);

/**
 * Riempie il periodo ripetendo lo schema. Ogni persona parte `step` posizioni più avanti della precedente;
 * `anchor` è il giorno in cui la prima persona è alla prima posizione (così le settimane proseguono).
 */
export function rotate(grid: Grid, people: readonly string[], days: readonly number[], pattern: readonly string[], step: number, anchor: number): Grid {
  if (!pattern.length) return grid;
  const out: Record<string, string> = { ...grid };
  const length = pattern.length;
  people.forEach((person, p) => {
    for (const day of days) {
      const token = pattern[(((day - anchor + p * step) % length) + length) % length];
      out[cellKey(person, day)] = token === '-' ? '' : token;
    }
  });
  return out;
}

export interface Warning {
  person: string;
  type: 'overlap' | 'rest' | 'unknown';
  day: number;
  /** Giorno del turno precedente (sovrapposizione e riposo). */
  previous?: number;
  /** Minuti di riposo effettivi. */
  rest?: number;
  text?: string;
}

export interface Summary {
  totals: { person: string; minutes: number; count: number }[];
  warnings: Warning[];
}

/** Ore per persona nel periodo e avvisi (contano anche i turni del giorno prima e di quello dopo). */
export function analyse(grid: Grid, people: readonly string[], days: readonly number[], shifts: ReadonlyMap<string, Shift>, minRest: number | null): Summary {
  const totals: Summary['totals'] = [];
  const warnings: Warning[] = [];
  if (!days.length) return { totals, warnings };
  const first = days[0];
  const last = days[days.length - 1];
  const inPeriod = (day: number) => day >= first && day <= last;
  // abbastanza giorni ai bordi da coprire il riposo richiesto
  const margin = 1 + Math.ceil((minRest ?? 0) / 1440);
  for (const person of people) {
    let minutes = 0;
    let count = 0;
    const list: { from: number; to: number; day: number }[] = [];
    for (let day = first - margin; day <= last + margin; day++) {
      const { found, unknown } = parseCell(grid[cellKey(person, day)] ?? '', shifts);
      for (const s of found) {
        list.push({ from: day * 1440 + s.start, to: day * 1440 + s.end, day });
        if (inPeriod(day)) {
          minutes += s.net;
          count++;
        }
      }
      if (inPeriod(day) && unknown.length) warnings.push({ person, type: 'unknown', day, text: unknown.join(' ') });
    }
    totals.push({ person, minutes, count });
    list.sort((a, b) => a.from - b.from || a.to - b.to);
    let busy: { to: number; day: number } | null = null;
    for (const item of list) {
      if (busy && (inPeriod(item.day) || inPeriod(busy.day))) {
        const rest = item.from - busy.to;
        if (rest < 0) warnings.push({ person, type: 'overlap', day: item.day, previous: busy.day });
        else if (minRest !== null && rest < minRest) warnings.push({ person, type: 'rest', day: item.day, previous: busy.day, rest });
      }
      if (!busy || item.to > busy.to) busy = item;
    }
  }
  return { totals, warnings };
}

// Caratteri dei font standard dei PDF (WinAnsi): ASCII, Latin-1 e pochi segni tipografici.
const WIN_ANSI = /[\u0020-\u007e\u00a0-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/;

/** Caratteri (una volta ciascuno) che nel PDF diventano la lettera base o «?». Spazi e controlli non contano. */
export function pdfReplaced(texts: readonly string[]): string[] {
  const out = new Set<string>();
  for (const ch of texts.join(' ').normalize('NFC')) {
    if (!WIN_ANSI.test(ch) && !/[\s\p{Cc}]/u.test(ch)) out.add(ch);
  }
  return [...out];
}
