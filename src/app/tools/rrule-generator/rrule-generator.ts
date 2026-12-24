// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura delle regole di ricorrenza iCalendar (RFC 5545 §3.3.10): lettura, scrittura, date, spiegazione e .ics.
// I giorni sono numeri interi (giorni dal 1970-01-01) e gli orari «di parete» millisecondi trattati come UTC.
import { buildTimezone, cleanText, escapeText, hashHex, isValidZone, joinLines, zonedToUtcMs } from '../ics-vcard-generator/ics-vcard-generator';

export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export const FREQS: readonly Freq[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
/** Codici dei giorni: l'indice 0 è lunedì. */
export const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

export const MAX_INPUT = 5000;
export const MAX_INTERVAL = 10_000;
export const MAX_COUNT = 100_000;
export const MAX_EXDATES = 200;
export const MAX_TITLE = 200;
const MAX_SCANNED_DAYS = 3_000_000;
const DAY_MS = 86_400_000;

export interface ByDay {
  day: number;
  /** 0 = tutti; 2 = il secondo; -1 = l'ultimo. */
  n: number;
}
export interface Until {
  y: number;
  mo: number;
  d: number;
  /** Millisecondi dalla mezzanotte; null = solo data. */
  time: number | null;
  utc: boolean;
}
export interface Rule {
  freq: Freq;
  interval: number;
  byMonth: number[];
  byWeekNo: number[];
  byYearDay: number[];
  byMonthDay: number[];
  byDay: ByDay[];
  bySetPos: number[];
  wkst: number;
  count: number | null;
  until: Until | null;
}

export type ErrorCode =
  | 'empty' | 'tooLong' | 'noFreq' | 'freq' | 'unsupported' | 'unknown' | 'duplicate' | 'value' | 'countUntil'
  | 'ordinal' | 'monthDayWeekly' | 'yearDay' | 'weekNo' | 'setPos' | 'date' | 'zone';

export class RruleError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly detail = '',
  ) {
    super(`${code} ${detail}`);
  }
}

export const newRule = (freq: Freq = 'WEEKLY'): Rule => ({
  freq, interval: 1, byMonth: [], byWeekNo: [], byYearDay: [], byMonthDay: [], byDay: [], bySetPos: [], wkst: 0, count: null, until: null,
});

// ---------------------------------------------------------------------------------------------------------------
// Date

export const dayNumber = (y: number, mo: number, d: number): number => Math.round(Date.UTC(y, mo - 1, d) / DAY_MS);
export function civil(day: number): { y: number; mo: number; d: number } {
  const x = new Date(day * DAY_MS);
  return { y: x.getUTCFullYear(), mo: x.getUTCMonth() + 1, d: x.getUTCDate() };
}
/** 0 = lunedì (il 1970-01-01 era giovedì). */
export const weekday = (day: number): number => (((day + 3) % 7) + 7) % 7;
const pad = (n: number, w = 2): string => String(n).padStart(w, '0');
export const isoDate = (day: number): string => {
  const c = civil(day);
  return `${pad(c.y, 4)}-${pad(c.mo)}-${pad(c.d)}`;
};

/** `AAAA-MM-GG` (o `AAAAMMGG`) valida fra il 1583 e il 9999, altrimenti null. */
export function parseDay(text: string): number | null {
  const m = /^(\d{4})(-?)(\d{2})\2(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[3]), Number(m[4])];
  if (y < 1583) return null;
  const day = dayNumber(y, mo, d);
  const c = civil(day);
  return c.y === y && c.mo === mo && c.d === d ? day : null;
}

/** `HH:MM` o `HH:MM:SS` in millisecondi dalla mezzanotte. */
export function parseClock(text: string): number | null {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
  if (!m) return null;
  const [h, mi, s] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
  return h < 24 && mi < 60 && s < 60 ? (h * 3600 + mi * 60 + s) * 1000 : null;
}
export const clockText = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}${s % 60 ? ':' + pad(s % 60) : ''}`;
};

const stampTime = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return pad(Math.floor(s / 3600)) + pad(Math.floor(s / 60) % 60) + pad(s % 60);
};
const basicDate = (day: number): string => isoDate(day).replace(/-/g, '');
/** Istante in ms (trattato come UTC) → `AAAAMMGGTHHMMSS`. */
const stamp = (ms: number): string => {
  const day = Math.floor(ms / DAY_MS);
  return `${basicDate(day)}T${stampTime(ms - day * DAY_MS)}`;
};

const isNamedZone = (zone: string): boolean => zone !== 'floating' && zone !== 'UTC';

/** Istante UTC → ora di parete nel fuso. */
export function utcToWall(utcMs: number, zone: string): number {
  if (!isNamedZone(zone)) return utcMs;
  let wall = utcMs - (zonedToUtcMs(utcMs, zone) - utcMs);
  wall += utcMs - zonedToUtcMs(wall, zone);
  return wall;
}

// ---------------------------------------------------------------------------------------------------------------
// Lettura e scrittura

function intList(name: string, value: string, max: number, signed: boolean): number[] {
  const out = value.split(',').map((v) => {
    const t = v.trim();
    const n = Number(t);
    if (!(signed ? /^[+-]?\d{1,3}$/ : /^\d{1,3}$/).test(t) || n === 0 || Math.abs(n) > max) throw new RruleError('value', `${name}=${t.slice(0, 20)}`);
    return n;
  });
  return [...new Set(out)].sort((a, b) => a - b);
}

/** Lista di numeri scritta a mano (spazi o virgole); vuoto = nessuno. */
export function numberList(name: 'BYMONTHDAY' | 'BYYEARDAY' | 'BYWEEKNO' | 'BYSETPOS', text: string): number[] {
  const t = text.trim().replace(/[\s,;]+/g, ',').replace(/^,|,$/g, '');
  const max = { BYMONTHDAY: 31, BYYEARDAY: 366, BYWEEKNO: 53, BYSETPOS: 366 }[name];
  return t === '' ? [] : intList(name, t, max, true);
}

function positiveInt(name: string, value: string, max: number): number {
  const n = /^\d{1,7}$/.test(value) ? Number(value) : 0;
  if (n < 1 || n > max) throw new RruleError('value', `${name}=${value.slice(0, 20)}`);
  return n;
}

function parseUntil(value: string): Until {
  const m = /^(\d{8})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/.exec(value);
  const day = m ? parseDay(m[1]) : null;
  const time = m?.[2] ? parseClock(`${m[2]}:${m[3]}:${m[4]}`) : null;
  if (!m || day === null || (m[2] && time === null)) throw new RruleError('value', `UNTIL=${value.slice(0, 20)}`);
  return { ...civil(day), time, utc: m[5] === 'Z' };
}

const UNSUPPORTED = ['BYHOUR', 'BYMINUTE', 'BYSECOND'];

/** Legge il valore di una RRULE (con o senza il prefisso `RRULE:`). */
export function parseRule(text: string): Rule {
  const body = text.trim().replace(/^RRULE:/i, '').replace(/;+$/, '').toUpperCase();
  if (body === '') throw new RruleError('empty');
  if (body.length > MAX_INPUT) throw new RruleError('tooLong');
  const parts = new Map<string, string>();
  for (const piece of body.split(';')) {
    const eq = piece.indexOf('=');
    if (eq < 1) throw new RruleError('unknown', piece.slice(0, 20));
    const key = piece.slice(0, eq).trim();
    if (parts.has(key)) throw new RruleError('duplicate', key);
    parts.set(key, piece.slice(eq + 1).trim());
  }
  const freq = parts.get('FREQ');
  if (!freq) throw new RruleError('noFreq');
  if (['SECONDLY', 'MINUTELY', 'HOURLY'].includes(freq)) throw new RruleError('unsupported', `FREQ=${freq}`);
  if (!(FREQS as readonly string[]).includes(freq)) throw new RruleError('freq', freq.slice(0, 20));
  const rule = newRule(freq as Freq);
  for (const [key, value] of parts) {
    if (key === 'FREQ') continue;
    if (key === 'INTERVAL') rule.interval = positiveInt(key, value, MAX_INTERVAL);
    else if (key === 'COUNT') rule.count = positiveInt(key, value, MAX_COUNT);
    else if (key === 'UNTIL') rule.until = parseUntil(value);
    else if (key === 'BYMONTH') rule.byMonth = intList(key, value, 12, false);
    else if (key === 'BYWEEKNO') rule.byWeekNo = intList(key, value, 53, true);
    else if (key === 'BYYEARDAY') rule.byYearDay = intList(key, value, 366, true);
    else if (key === 'BYMONTHDAY') rule.byMonthDay = intList(key, value, 31, true);
    else if (key === 'BYSETPOS') rule.bySetPos = intList(key, value, 366, true);
    else if (key === 'BYDAY') {
      rule.byDay = sortByDay(
        value.split(',').map((v) => {
          const m = /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(v.trim());
          const n = m?.[1] ? Number(m[1]) : 0;
          if (!m || (m[1] && (n === 0 || Math.abs(n) > 53))) throw new RruleError('value', `BYDAY=${v.slice(0, 20)}`);
          return { day: DAYS.indexOf(m[2] as (typeof DAYS)[number]), n };
        }),
      );
    } else if (key === 'WKST') {
      const i = (DAYS as readonly string[]).indexOf(value);
      if (i < 0) throw new RruleError('value', `WKST=${value.slice(0, 20)}`);
      rule.wkst = i;
    } else if (UNSUPPORTED.includes(key)) throw new RruleError('unsupported', key);
    else throw new RruleError('unknown', key.slice(0, 20));
  }
  validateRule(rule);
  return rule;
}

export function sortByDay(list: ByDay[]): ByDay[] {
  const unique = new Map(list.map((b) => [`${b.n}:${b.day}`, b]));
  return [...unique.values()].sort((a, b) => a.n - b.n || a.day - b.day);
}

/** Vincoli fra le parti (RFC 5545 §3.3.10). */
export function validateRule(r: Rule): void {
  if (r.count !== null && r.until !== null) throw new RruleError('countUntil');
  if (r.byDay.some((b) => b.n !== 0) && ((r.freq !== 'MONTHLY' && r.freq !== 'YEARLY') || r.byWeekNo.length)) throw new RruleError('ordinal');
  if (r.byMonthDay.length && r.freq === 'WEEKLY') throw new RruleError('monthDayWeekly');
  if (r.byYearDay.length && r.freq !== 'YEARLY') throw new RruleError('yearDay');
  if (r.byWeekNo.length && r.freq !== 'YEARLY') throw new RruleError('weekNo');
  if (r.bySetPos.length && !(r.byMonth.length || r.byWeekNo.length || r.byYearDay.length || r.byMonthDay.length || r.byDay.length)) {
    throw new RruleError('setPos');
  }
}

export const byDayText = (b: ByDay): string => (b.n ? String(b.n) : '') + DAYS[b.day];

export function formatUntil(u: Until): string {
  const date = basicDate(dayNumber(u.y, u.mo, u.d));
  return u.time === null ? date : `${date}T${stampTime(u.time)}${u.utc ? 'Z' : ''}`;
}

export function formatRule(r: Rule): string {
  const parts = [`FREQ=${r.freq}`];
  if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  const list = (name: string, values: (number | string)[]): void => {
    if (values.length) parts.push(`${name}=${values.join(',')}`);
  };
  list('BYMONTH', r.byMonth);
  list('BYWEEKNO', r.byWeekNo);
  list('BYYEARDAY', r.byYearDay);
  list('BYMONTHDAY', r.byMonthDay);
  list('BYDAY', r.byDay.map(byDayText));
  list('BYSETPOS', r.bySetPos);
  if (r.count !== null) parts.push(`COUNT=${r.count}`);
  if (r.until) parts.push(`UNTIL=${formatUntil(r.until)}`);
  if (r.wkst !== 0) parts.push(`WKST=${DAYS[r.wkst]}`);
  return parts.join(';');
}

/**
 * Rende UNTIL coerente con DTSTART, come chiede la RFC: stesso tipo (data o data e ora) e, se l'evento ha un fuso
 * o è in UTC, orario in UTC. Una data sola vale fino a fine giornata.
 */
export function coherentUntil(u: Until, allDay: boolean, zone: string): Until {
  const day = dayNumber(u.y, u.mo, u.d);
  if (allDay) {
    if (u.time === null) return u;
    const wall = u.utc ? utcToWall(day * DAY_MS + u.time, zone) : day * DAY_MS;
    return { ...civil(Math.floor(wall / DAY_MS)), time: null, utc: false };
  }
  if (zone === 'floating') {
    return { y: u.y, mo: u.mo, d: u.d, time: u.time ?? DAY_MS - 1000, utc: false };
  }
  if (u.time !== null && u.utc) return u;
  const wall = day * DAY_MS + (u.time ?? DAY_MS - 1000);
  const utc = zone === 'UTC' ? wall : zonedToUtcMs(wall, zone);
  const utcDay = Math.floor(utc / DAY_MS);
  return { ...civil(utcDay), time: utc - utcDay * DAY_MS, utc: true };
}

// ---------------------------------------------------------------------------------------------------------------
// Date delle ricorrenze

export interface Start {
  day: number;
  /** Millisecondi dalla mezzanotte; ignorati se `allDay`. */
  time: number;
  allDay: boolean;
  /** 'floating', 'UTC' o un nome IANA. */
  zone: string;
}

export interface ExpandOptions {
  limit: number;
  exdates?: ReadonlySet<number>;
  /** Mostra solo le date da questo giorno (COUNT conta comunque dall'inizio). */
  from?: number;
}

export interface Expansion {
  days: number[];
  /** Ci sono altre date oltre il limite. */
  more: boolean;
  /** Prima data prodotta dalla regola (serve a controllare la coerenza con DTSTART). */
  first: number | null;
}

/** Primo giorno della settimana 1: la prima che inizia da WKST e ha almeno 4 giorni nell'anno. */
function weekOne(y: number, wkst: number): number {
  const jan1 = dayNumber(y, 1, 1);
  const offset = (weekday(jan1) - wkst + 7) % 7;
  return jan1 - offset + (offset > 3 ? 7 : 0);
}

const inList = (list: number[], pos: number, length: number): boolean => list.includes(pos) || list.includes(pos - length - 1);

function matcher(r: Rule): (day: number) => boolean {
  return (day) => {
    const { y, mo, d } = civil(day);
    if (r.byMonth.length && !r.byMonth.includes(mo)) return false;
    if (r.byWeekNo.length) {
      let wy = y;
      if (day < weekOne(y, r.wkst)) wy = y - 1;
      else if (day >= weekOne(y + 1, r.wkst)) wy = y + 1;
      const first = weekOne(wy, r.wkst);
      if (!inList(r.byWeekNo, Math.floor((day - first) / 7) + 1, (weekOne(wy + 1, r.wkst) - first) / 7)) return false;
    }
    if (r.byYearDay.length && !inList(r.byYearDay, day - dayNumber(y, 1, 1) + 1, dayNumber(y + 1, 1, 1) - dayNumber(y, 1, 1))) return false;
    if (r.byMonthDay.length && !inList(r.byMonthDay, d, dayNumber(y, mo + 1, 1) - dayNumber(y, mo, 1))) return false;
    if (r.byDay.length) {
      const wd = weekday(day);
      // l'ordinale conta nel mese se la regola è mensile o limitata a certi mesi, altrimenti nell'anno
      const inMonth = r.freq === 'MONTHLY' || r.byMonth.length > 0;
      const from = inMonth ? dayNumber(y, mo, 1) : dayNumber(y, 1, 1);
      const to = inMonth ? dayNumber(y, mo + 1, 1) : dayNumber(y + 1, 1, 1);
      const nth = Math.floor((day - from) / 7) + 1;
      const fromEnd = -(Math.floor((to - 1 - day) / 7) + 1);
      return r.byDay.some((b) => b.day === wd && (b.n === 0 || b.n === nth || b.n === fromEnd));
    }
    return true;
  };
}

/** Le parti mancanti si ricavano da DTSTART (come nelle implementazioni di riferimento). */
function withDefaults(r: Rule, start: number): Rule {
  if (r.byWeekNo.length || r.byYearDay.length || r.byMonthDay.length || r.byDay.length) return r;
  const c = civil(start);
  if (r.freq === 'YEARLY') return { ...r, byMonth: r.byMonth.length ? r.byMonth : [c.mo], byMonthDay: [c.d] };
  if (r.freq === 'MONTHLY') return { ...r, byMonthDay: [c.d] };
  if (r.freq === 'WEEKLY') return { ...r, byDay: [{ day: weekday(start), n: 0 }] };
  return r;
}

/** Giorni [primo, fine) del periodo k-esimo. */
function period(r: Rule, start: number, k: number): [number, number] {
  const c = civil(start);
  const step = k * r.interval;
  switch (r.freq) {
    case 'DAILY':
      return [start + step, start + step + 1];
    case 'WEEKLY': {
      const first = start - ((weekday(start) - r.wkst + 7) % 7) + 7 * step;
      return [first, first + 7];
    }
    case 'MONTHLY':
      return [dayNumber(c.y, c.mo + step, 1), dayNumber(c.y, c.mo + step + 1, 1)];
    case 'YEARLY':
      return [dayNumber(c.y + step, 1, 1), dayNumber(c.y + step + 1, 1, 1)];
  }
}

export function expand(rule: Rule, start: Start, opts: ExpandOptions): Expansion {
  const full = withDefaults(rule, start.day);
  const matches = matcher(full);
  const time = start.allDay ? 0 : start.time;
  const u = rule.until;
  const afterUntil = (day: number): boolean => {
    if (!u) return false;
    const untilDay = dayNumber(u.y, u.mo, u.d);
    if (start.allDay || u.time === null) return day > untilDay;
    const wall = day * DAY_MS + time;
    const instant = u.utc && isNamedZone(start.zone) ? zonedToUtcMs(wall, start.zone) : wall;
    return instant > untilDay * DAY_MS + u.time;
  };
  const out: Expansion = { days: [], more: false, first: null };
  const lastDay = dayNumber(9999, 12, 31);
  let count = 0;
  let scanned = 0;
  let lastHit = 0;
  for (let k = 0; scanned < MAX_SCANNED_DAYS; k++) {
    const [first, end] = period(full, start.day, k);
    if (!Number.isFinite(first) || first > lastDay) break;
    scanned += end - first;
    let set: number[] = [];
    for (let day = first; day < end && day <= lastDay; day++) if (matches(day)) set.push(day);
    if (full.bySetPos.length) {
      const all = set;
      set = all.filter((_, i) => inList(full.bySetPos, i + 1, all.length));
    }
    // il calendario si ripete ogni 400 anni: tanti giorni esaminati senza risultati vuol dire regola impossibile
    if (set.length) lastHit = scanned;
    else if (scanned - lastHit > 150_000) break;
    for (const day of set) {
      if (day < start.day) continue;
      if (afterUntil(day)) return out;
      if (rule.count !== null && count >= rule.count) return out;
      count++;
      out.first ??= day;
      if (opts.exdates?.has(day) || (opts.from !== undefined && day < opts.from)) continue;
      if (out.days.length >= opts.limit) {
        out.more = true;
        return out;
      }
      out.days.push(day);
    }
    // oltre UNTIL non serve continuare, anche se i periodi restano vuoti
    if (u && first > dayNumber(u.y, u.mo, u.d) + 1) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Blocco iCalendar incollato

export interface ParsedBlock {
  rule: Rule;
  start: Start | null;
  exdates: number[];
}

interface Stamp {
  day: number;
  time: number | null;
  utc: boolean;
}

function parseStamp(value: string): Stamp {
  const m = /^(\d{8})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/i.exec(value.trim());
  const day = m ? parseDay(m[1]) : null;
  const time = m?.[2] ? parseClock(`${m[2]}:${m[3]}:${m[4]}`) : null;
  if (!m || day === null || (m[2] && time === null)) throw new RruleError('date', value.slice(0, 20));
  return { day, time, utc: m[5]?.toUpperCase() === 'Z' };
}

/** Accetta il solo valore della regola o un blocco con DTSTART, RRULE ed EXDATE (anche un intero VEVENT). */
export function parseBlock(text: string): ParsedBlock {
  if (text.length > MAX_INPUT) throw new RruleError('tooLong');
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) throw new RruleError('empty');
  let ruleText: string | null = null;
  let start: Start | null = null;
  const excluded: { stamp: Stamp; zone: string }[] = [];
  // un VTIMEZONE ha a sua volta DTSTART e RRULE: va saltato
  let inZoneBlock = false;
  for (const line of lines) {
    if (/^BEGIN:VTIMEZONE$/i.test(line)) inZoneBlock = true;
    if (/^END:VTIMEZONE$/i.test(line)) inZoneBlock = false;
    if (inZoneBlock) continue;
    const m = /^(DTSTART|EXDATE|RRULE)((?:;[^:]*)?):(.*)$/i.exec(line);
    if (!m) {
      if (/^FREQ=/i.test(line)) ruleText = line;
      continue;
    }
    const name = m[1].toUpperCase();
    const tzid = /;TZID="?([^;:"]+)"?/i.exec(m[2])?.[1];
    if (tzid && !isValidZone(tzid)) throw new RruleError('zone', tzid.slice(0, 40));
    if (name === 'RRULE') ruleText = m[3];
    else if (name === 'DTSTART') {
      const s = parseStamp(m[3]);
      start = { day: s.day, time: s.time ?? 0, allDay: s.time === null, zone: tzid ?? (s.utc ? 'UTC' : 'floating') };
    } else {
      for (const v of m[3].split(',')) excluded.push({ stamp: parseStamp(v), zone: tzid ?? '' });
      if (excluded.length > MAX_EXDATES) throw new RruleError('tooLong');
    }
  }
  if (ruleText === null) throw new RruleError(lines.length === 1 ? 'noFreq' : 'empty');
  const zone = start?.zone ?? 'floating';
  const exdates = excluded.map(({ stamp: s }) =>
    s.utc && s.time !== null ? Math.floor(utcToWall(s.day * DAY_MS + s.time, zone) / DAY_MS) : s.day,
  );
  return { rule: parseRule(ruleText), start, exdates: [...new Set(exdates)].sort((a, b) => a - b) };
}

/** Elenco di date scritte a mano (una per riga o separate da virgole/spazi). */
export function parseExdates(text: string): { days: number[]; bad: string[] } {
  const pieces = text.split(/[\s,;]+/).filter(Boolean);
  const days: number[] = [];
  const bad: string[] = [];
  for (const p of pieces.slice(0, MAX_EXDATES)) {
    const day = parseDay(p);
    if (day === null) bad.push(p.slice(0, 20));
    else days.push(day);
  }
  if (pieces.length > MAX_EXDATES) bad.push('…');
  return { days: [...new Set(days)].sort((a, b) => a - b), bad };
}

// ---------------------------------------------------------------------------------------------------------------
// Modulo della pagina ↔ regola

export type End = 'never' | 'count' | 'until';
export interface Form {
  freq: Freq;
  interval: string;
  /** Giorni della settimana senza ordinale. */
  days: number[];
  ordinals: ByDay[];
  months: number[];
  monthDays: string;
  yearDays: string;
  weekNos: string;
  setPos: string;
  wkst: number;
  end: End;
  count: string;
  untilDate: string;
  /** Ora di parete nel fuso di DTSTART; vuota = tutto il giorno indicato. */
  untilTime: string;
}

/** Solo i campi che hanno senso per la frequenza scelta finiscono nella regola. */
export function ruleFromForm(f: Form, allDay: boolean, zone: string): Rule {
  const rule = newRule(f.freq);
  const yearly = f.freq === 'YEARLY';
  rule.interval = positiveInt('INTERVAL', f.interval.trim() || '1', MAX_INTERVAL);
  rule.byMonth = [...f.months].sort((a, b) => a - b);
  if (f.freq !== 'WEEKLY') rule.byMonthDay = numberList('BYMONTHDAY', f.monthDays);
  if (yearly) {
    rule.byYearDay = numberList('BYYEARDAY', f.yearDays);
    rule.byWeekNo = numberList('BYWEEKNO', f.weekNos);
  }
  const ordinals = (f.freq === 'MONTHLY' || yearly) && !rule.byWeekNo.length ? f.ordinals : [];
  // «ogni lunedì» assorbe «il secondo lunedì»
  rule.byDay = sortByDay([...f.days.map((day) => ({ day, n: 0 })), ...ordinals.filter((o) => !f.days.includes(o.day))]);
  rule.bySetPos = numberList('BYSETPOS', f.setPos);
  rule.wkst = f.wkst;
  if (f.end === 'count') rule.count = positiveInt('COUNT', f.count.trim(), MAX_COUNT);
  if (f.end === 'until') {
    const day = parseDay(f.untilDate);
    const time = allDay || f.untilTime === '' ? null : parseClock(f.untilTime);
    if (day === null || (!allDay && f.untilTime !== '' && time === null)) throw new RruleError('value', 'UNTIL');
    rule.until = coherentUntil({ ...civil(day), time, utc: false }, allDay, zone);
  }
  validateRule(rule);
  return rule;
}

export function formFromRule(r: Rule, allDay: boolean, zone: string): Form {
  let untilDate = '';
  let untilTime = '';
  if (r.until) {
    const u = coherentUntil(r.until, allDay, zone);
    let wall = dayNumber(u.y, u.mo, u.d) * DAY_MS + (u.time ?? 0);
    if (u.utc) wall = utcToWall(wall, zone);
    const day = Math.floor(wall / DAY_MS);
    untilDate = isoDate(day);
    if (u.time !== null && wall - day * DAY_MS !== DAY_MS - 1000) untilTime = clockText(wall - day * DAY_MS);
  }
  return {
    freq: r.freq,
    interval: String(r.interval),
    days: r.byDay.filter((b) => b.n === 0).map((b) => b.day),
    ordinals: r.byDay.filter((b) => b.n !== 0),
    months: [...r.byMonth],
    monthDays: r.byMonthDay.join(', '),
    yearDays: r.byYearDay.join(', '),
    weekNos: r.byWeekNo.join(', '),
    setPos: r.bySetPos.join(', '),
    wkst: r.wkst,
    end: r.count !== null ? 'count' : r.until ? 'until' : 'never',
    count: String(r.count ?? 10),
    untilDate,
    untilTime,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Spiegazione a parole

export interface Words {
  t: (key: string, params?: Record<string, string | number>) => string;
  month: (mo: number) => string;
  weekday: (day: number) => string;
  date: (day: number) => string;
}

function joinList(items: string[], w: Words): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${w.t('rrl.x.and')} ${items[items.length - 1]}`;
}

/** «il 2º», «l'ultimo», «la penultima»…: `f` per i nomi femminili (in italiano la domenica). */
function ordinal(n: number, f: boolean, w: Words): string {
  const g = f ? '.f' : '';
  if (n === -1) return w.t('rrl.x.last' + g);
  if (n === -2) return w.t('rrl.x.secondLast' + g);
  const abs = Math.abs(n);
  // suffissi inglesi (th, st, nd, rd); in italiano sono vuoti
  const suffixes = w.t('rrl.x.suffixes').split(',');
  const suffix = suffixes[abs % 100 >= 11 && abs % 100 <= 13 ? 0 : abs % 10] ?? suffixes[0];
  return w.t((n > 0 ? 'rrl.x.nth' : 'rrl.x.nthLast') + g, { n: `${abs}${suffix}` });
}

export function explain(rule: Rule, start: Start, w: Words): string {
  const r = rule.byMonth.length || rule.byWeekNo.length || rule.byYearDay.length || rule.byMonthDay.length || rule.byDay.length
    ? rule
    : withDefaults(rule, start.day);
  const parts = [r.interval === 1 ? w.t('rrl.x.every.' + r.freq) : w.t('rrl.x.everyN.' + r.freq, { n: r.interval })];
  if (r.byDay.every((b) => b.n === 0)) {
    if (r.byDay.length) parts.push(w.t('rrl.x.on', { list: joinList(r.byDay.map((b) => w.weekday(b.day)), w) }));
  } else {
    const items = r.byDay.map((b) => (b.n ? `${ordinal(b.n, b.day === 6, w)} ${w.weekday(b.day)}` : w.t('rrl.x.any', { day: w.weekday(b.day) })));
    const scope = r.freq === 'MONTHLY' || r.byMonth.length ? 'rrl.x.ofMonth' : 'rrl.x.ofYear';
    parts.push(w.t(scope, { list: joinList(items, w) }));
  }
  if (r.byMonthDay.length) {
    const items = r.byMonthDay.map((n) => (n > 0 ? w.t('rrl.x.dayN', { n }) : ordinal(n, false, w)));
    parts.push(w.t(r.byDay.length ? 'rrl.x.monthDayIf' : 'rrl.x.monthDay', { list: joinList(items, w) }));
  }
  if (r.byYearDay.length) parts.push(w.t('rrl.x.yearDay', { list: r.byYearDay.join(', ') }));
  if (r.byWeekNo.length) parts.push(w.t('rrl.x.weekNo', { list: r.byWeekNo.join(', ') }));
  if (r.byMonth.length) parts.push(w.t('rrl.x.months', { list: joinList(r.byMonth.map((m) => w.month(m)), w) }));
  if (r.bySetPos.length) {
    parts.push(w.t('rrl.x.setPos', { list: joinList(r.bySetPos.map((n) => ordinal(n, true, w)), w) }));
  }
  if (r.count !== null) parts.push(w.t('rrl.x.count', { n: r.count }));
  if (r.until) {
    let day = dayNumber(r.until.y, r.until.mo, r.until.d);
    if (r.until.utc && r.until.time !== null) day = Math.floor(utcToWall(day * DAY_MS + r.until.time, start.zone) / DAY_MS);
    parts.push(w.t('rrl.x.until', { date: w.date(day) }));
  }
  return parts.join(', ') + '.';
}

// ---------------------------------------------------------------------------------------------------------------
// File .ics

export interface IcsInput {
  title: string;
  /** Durata in minuti (ignorata per gli eventi di tutto il giorno). */
  duration: number;
  start: Start;
  rule: Rule;
  exdates: number[];
}

/** DTSTART, RRULE ed EXDATE come righe iCalendar (senza piegatura). */
export function ruleLines(rule: Rule, start: Start, exdates: number[]): string[] {
  const value = (day: number): string => {
    if (start.allDay) return basicDate(day);
    return stamp(day * DAY_MS + start.time) + (start.zone === 'UTC' ? 'Z' : '');
  };
  const params = start.allDay ? ';VALUE=DATE' : isNamedZone(start.zone) ? `;TZID=${start.zone}` : '';
  const lines = [`DTSTART${params}:${value(start.day)}`, `RRULE:${formatRule(rule)}`];
  if (exdates.length) lines.push(`EXDATE${params}:${exdates.map(value).join(',')}`);
  return lines;
}

export function buildIcs(input: IcsInput, nowMs: number): string {
  const { start, rule, exdates } = input;
  const title = cleanText(input.title).trim().slice(0, MAX_TITLE);
  const [dtstart, ...rest] = ruleLines(rule, start, exdates);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//rrstudio//Tools RRULE generator//EN', 'CALSCALE:GREGORIAN'];
  if (!start.allDay && isNamedZone(start.zone)) lines.push(...buildTimezone(start.zone, civil(start.day).y));
  const uid = hashHex([title, dtstart, ...rest].join('|'));
  lines.push('BEGIN:VEVENT', `UID:${uid}@tools.rrstudio.app`, `DTSTAMP:${stamp(nowMs)}Z`, dtstart);
  if (!start.allDay) lines.push(`DURATION:PT${Math.max(0, Math.floor(input.duration))}M`);
  lines.push(`SUMMARY:${escapeText(title)}`, ...rest, 'END:VEVENT', 'END:VCALENDAR');
  return joinLines(lines);
}
