// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Lettura di file iCalendar (RFC 5545): eventi, fusi orari (IANA o VTIMEZONE), ricorrenze e CSV. Logica pura.
 * Gli orari «di calendario» (wall) sono millisecondi calcolati come se fossero UTC.
 */
import { zonedToUtcMs, isValidZone } from '../ics-vcard-generator/ics-vcard-generator';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_EVENTS = 5000;
const DAY = 86_400_000;
const MAX_EMPTY_PERIODS = 20_000;
const MAX_STEPS = 200_000;

export const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}
export interface Component {
  name: string;
  props: Prop[];
  children: Component[];
}

export interface DateValue {
  wall: number;
  dateOnly: boolean;
  utc: boolean;
  /** TZID dichiarato, o null (UTC, ora locale o solo data). */
  tzid: string | null;
}

export interface ByDay {
  /** 0 = ogni, 2 = secondo, -1 = ultimo. */
  nth: number;
  day: number;
}

export interface Rule {
  freq: Freq;
  interval: number;
  count: number | null;
  until: DateValue | null;
  byDay: ByDay[];
  byMonthDay: number[];
  byMonth: number[];
  bySetPos: number[];
  wkst: number;
}

export interface Observance {
  start: number;
  from: number;
  to: number;
  rule: Rule | null;
  rdates: number[];
}
export type Timezones = Map<string, Observance[]>;

export interface CalEvent {
  uid: string;
  title: string;
  location: string;
  description: string;
  status: string;
  start: DateValue;
  /** Durata in millisecondi (per gli eventi di tutto il giorno: multipli di un giorno). */
  duration: number;
  rule: Rule | null;
  /** Testo RRULE originale ('' se non c'è). */
  rawRule: string;
  /** La regola c'è ma non si sa interpretare: si mostra solo il primo appuntamento. */
  ruleUnsupported: boolean;
  exdates: DateValue[];
  rdates: DateValue[];
  /** Valorizzato se l'evento sostituisce una singola ricorrenza. */
  recurrenceId: DateValue | null;
}

export interface Calendar {
  name: string;
  events: CalEvent[];
  zones: Timezones;
  /** TZID né noti né definiti nel file: gli orari restano come scritti. */
  unknownZones: string[];
  /** Eventi scartati perché senza una data di inizio leggibile. */
  skipped: number;
  truncated: boolean;
}

export type ParseResult = { ok: true; calendar: Calendar } | { ok: false; error: 'empty' | 'notCalendar' | 'noEvents' | 'size' };

// ---- Righe e componenti ----

/** Toglie le continuazioni (a capo seguito da spazio o tab) sui byte: la piega può spezzare un carattere UTF-8. */
export function decodeIcs(bytes: Uint8Array): string {
  const out = new Uint8Array(bytes.length);
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 13 || b === 10) {
      const after = b === 13 && bytes[i + 1] === 10 ? i + 2 : i + 1;
      if (bytes[after] === 32 || bytes[after] === 9) {
        i = after;
        continue;
      }
    }
    out[n++] = b;
  }
  return new TextDecoder('utf-8').decode(out.subarray(0, n));
}

export function parseLine(line: string): Prop | null {
  let i = 0;
  let quoted = false;
  const parts: string[] = [];
  let last = 0;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === ';' || c === ':')) {
      parts.push(line.slice(last, i));
      last = i + 1;
      if (c === ':') break;
    }
  }
  if (i >= line.length || !parts[0]) return null;
  const params: Record<string, string> = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/"/g, '');
  }
  // il prefisso di gruppo (es. «item1.») non fa parte del nome
  return { name: parts[0].replace(/^.*\./, '').toUpperCase(), params, value: line.slice(i + 1) };
}

export function parseComponents(text: string): Component {
  const root: Component = { name: '', props: [], children: [] };
  const stack = [root];
  const unfolded = text.replace(/^\uFEFF/, '').replace(/(\r\n|\r|\n)[ \t]/g, '');
  for (const line of unfolded.split(/\r\n|\r|\n/)) {
    const prop = parseLine(line);
    if (!prop) continue;
    if (prop.name === 'BEGIN') {
      const child: Component = { name: prop.value.trim().toUpperCase(), props: [], children: [] };
      stack[stack.length - 1].children.push(child);
      stack.push(child);
    } else if (prop.name === 'END') {
      const name = prop.value.trim().toUpperCase();
      const at = stack.map((c) => c.name).lastIndexOf(name);
      if (at > 0) stack.length = at;
    } else stack[stack.length - 1].props.push(prop);
  }
  return root;
}

export function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

const first = (c: Component, name: string): Prop | undefined => c.props.find((p) => p.name === name);
const textOf = (c: Component, name: string): string => unescapeText(first(c, name)?.value ?? '').trim();

// ---- Valori ----

export function parseDateValue(value: string, tzid: string | null = null): DateValue | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [1, 2, 3, 4, 5, 6].map((i) => Number(m[i] ?? 0));
  const wall = utcMs(y, mo - 1, d, h, mi, s);
  const check = new Date(wall);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59 || s > 60) return null;
  const dateOnly = m[4] === undefined;
  const utc = !!m[7];
  return { wall, dateOnly, utc, tzid: dateOnly || utc ? null : tzid };
}

/** Come Date.UTC ma senza trasformare gli anni 0-99 in 1900-1999. */
function utcMs(y: number, m: number, d: number, h = 0, mi = 0, s = 0): number {
  const t = new Date(0);
  t.setUTCFullYear(y, m, d);
  t.setUTCHours(h, mi, s, 0);
  return t.getTime();
}

function dateValues(prop: Prop): DateValue[] {
  return prop.value
    .split(',')
    .map((v) => parseDateValue(v.split('/')[0], prop.params['TZID'] ?? null))
    .filter((v): v is DateValue => v !== null);
}

/** Durata RFC 5545 (P1W, P1DT2H30M…) in millisecondi; null se non valida. */
export function parseDuration(value: string): number | null {
  const m = /^([+-])?P(?:(\d+)W|(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)$/.exec(value.trim());
  if (!m || !m.slice(2).some((g) => g !== undefined)) return null;
  const n = (i: number) => Number(m[i] ?? 0);
  const ms = n(2) * 7 * DAY + n(3) * DAY + n(4) * 3_600_000 + n(5) * 60_000 + n(6) * 1000;
  return m[1] === '-' ? -ms : ms;
}

/** Regola di ricorrenza; null se usa parti che qui non si calcolano (ore, settimane dell'anno…) o non è valida. */
export function parseRule(value: string): Rule | null {
  const rule: Rule = { freq: 'DAILY', interval: 1, count: null, until: null, byDay: [], byMonthDay: [], byMonth: [], bySetPos: [], wkst: 1 };
  let freq = false;
  const numbers = (v: string, max: number, signed: boolean): number[] | null => {
    const out = v.split(',').map(Number);
    return out.every((n) => Number.isInteger(n) && n !== 0 && Math.abs(n) <= max && (signed || n > 0)) ? out : null;
  };
  for (const part of value.trim().toUpperCase().split(';')) {
    if (!part) continue;
    const [key, v = ''] = part.split('=');
    if (key === 'FREQ') {
      if (v !== 'DAILY' && v !== 'WEEKLY' && v !== 'MONTHLY' && v !== 'YEARLY') return null;
      rule.freq = v;
      freq = true;
    } else if (key === 'INTERVAL' || key === 'COUNT') {
      if (!/^\d{1,6}$/.test(v) || Number(v) < 1) return null;
      if (key === 'INTERVAL') rule.interval = Number(v);
      else rule.count = Number(v);
    } else if (key === 'UNTIL') {
      rule.until = parseDateValue(v);
      if (!rule.until) return null;
    } else if (key === 'BYDAY') {
      for (const item of v.split(',')) {
        const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(item);
        if (!m) return null;
        rule.byDay.push({ nth: Number(m[1] ?? 0), day: WEEKDAYS.indexOf(m[2] as (typeof WEEKDAYS)[number]) });
      }
    } else if (key === 'BYMONTHDAY' || key === 'BYMONTH' || key === 'BYSETPOS') {
      const list = numbers(v, key === 'BYMONTHDAY' ? 31 : key === 'BYMONTH' ? 12 : 366, key !== 'BYMONTH');
      if (!list) return null;
      if (key === 'BYMONTHDAY') rule.byMonthDay = list;
      else if (key === 'BYMONTH') rule.byMonth = list;
      else rule.bySetPos = list;
    } else if (key === 'WKST') {
      rule.wkst = WEEKDAYS.indexOf(v as (typeof WEEKDAYS)[number]);
      if (rule.wkst < 0) return null;
    } else if (!key.startsWith('X-')) return null;
  }
  return freq ? rule : null;
}

// ---- Ricorrenze ----

const monthLength = (y: number, m: number): number => new Date(utcMs(y, m + 1, 0)).getUTCDate();
const weekday = (ms: number): number => new Date(ms).getUTCDay();

/** Giorni (mezzanotte) di un intervallo che rispettano BYDAY, con l'ordinale contato dentro l'intervallo. */
function byDayIn(from: number, days: number, byDay: ByDay[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < days; i++) {
    const t = from + i * DAY;
    const wd = weekday(t);
    const nth = Math.floor(i / 7) + 1;
    const fromEnd = -(Math.floor((days - 1 - i) / 7) + 1);
    if (byDay.some((b) => b.day === wd && (b.nth === 0 || b.nth === nth || b.nth === fromEnd))) out.push(t);
  }
  return out;
}

function monthDays(y: number, m: number, rule: Rule, startDay: number): number[] {
  const len = monthLength(y, m);
  const base = utcMs(y, m, 1);
  const wanted = rule.byMonthDay.map((d) => (d > 0 ? d : len + d + 1)).filter((d) => d >= 1 && d <= len);
  if (rule.byDay.length) {
    const days = byDayIn(base, len, rule.byDay);
    return rule.byMonthDay.length ? days.filter((t) => wanted.includes(new Date(t).getUTCDate())) : days;
  }
  if (rule.byMonthDay.length) return wanted.map((d) => base + (d - 1) * DAY);
  return startDay <= len ? [base + (startDay - 1) * DAY] : [];
}

/** Giorni candidati del periodo `k` della regola, a mezzanotte. */
function periodDays(rule: Rule, startDate: number, k: number): number[] {
  const s = new Date(startDate);
  const y0 = s.getUTCFullYear();
  const m0 = s.getUTCMonth();
  const step = k * rule.interval;
  const inMonth = (t: number) => !rule.byMonth.length || rule.byMonth.includes(new Date(t).getUTCMonth() + 1);
  if (rule.freq === 'DAILY') {
    const t = startDate + step * DAY;
    const d = new Date(t);
    const len = monthLength(d.getUTCFullYear(), d.getUTCMonth());
    const dayOk = !rule.byMonthDay.length || rule.byMonthDay.some((n) => (n > 0 ? n : len + n + 1) === d.getUTCDate());
    const wdOk = !rule.byDay.length || rule.byDay.some((b) => b.day === d.getUTCDay());
    return inMonth(t) && dayOk && wdOk ? [t] : [];
  }
  if (rule.freq === 'WEEKLY') {
    const week = startDate - ((s.getUTCDay() - rule.wkst + 7) % 7) * DAY + step * 7 * DAY;
    const days = rule.byDay.length ? rule.byDay.map((b) => b.day) : [s.getUTCDay()];
    return [...new Set(days)].map((wd) => week + ((wd - rule.wkst + 7) % 7) * DAY).filter(inMonth);
  }
  if (rule.freq === 'MONTHLY') {
    const month = utcMs(y0, m0 + step, 1);
    const d = new Date(month);
    return inMonth(month) ? monthDays(d.getUTCFullYear(), d.getUTCMonth(), rule, s.getUTCDate()) : [];
  }
  const y = y0 + step;
  if (rule.byDay.length && !rule.byMonth.length && !rule.byMonthDay.length) {
    return byDayIn(utcMs(y, 0, 1), monthLength(y, 1) === 29 ? 366 : 365, rule.byDay);
  }
  const months = rule.byMonth.length
    ? rule.byMonth.map((m) => m - 1)
    : rule.byDay.length || rule.byMonthDay.length
      ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
      : [m0];
  return months.flatMap((m) => monthDays(y, m, rule, s.getUTCDate()));
}

/**
 * Inizi (wall) della serie, in ordine: il primo è sempre DTSTART e conta per COUNT.
 * `past` dice se un istante supera UNTIL.
 */
export function* ruleDates(start: number, rule: Rule, past: (wall: number) => boolean = () => false): Generator<number> {
  yield start;
  let emitted = 1;
  const startDate = Math.floor(start / DAY) * DAY;
  const time = start - startDate;
  let empty = 0;
  for (let k = 0; k < MAX_STEPS && empty < MAX_EMPTY_PERIODS; k++) {
    let days = [...new Set(periodDays(rule, startDate, k))].sort((a, b) => a - b);
    if (rule.bySetPos.length) {
      const picked = rule.bySetPos.map((p) => days[p > 0 ? p - 1 : days.length + p]).filter((t) => t !== undefined);
      days = [...new Set(picked)].sort((a, b) => a - b);
    }
    empty = days.length ? 0 : empty + 1;
    for (const day of days) {
      const wall = day + time;
      if (wall <= start) continue;
      if ((rule.count !== null && emitted >= rule.count) || past(wall) || !(new Date(wall).getUTCFullYear() <= 9999)) return;
      emitted++;
      yield wall;
    }
    if (rule.count !== null && emitted >= rule.count) return;
  }
}

// ---- Fusi ----

/** Nome IANA ricavabile dal TZID (anche con prefisso, es. «/mozilla.org/…/Europe/Rome»), o null. */
export function ianaZone(tzid: string): string | null {
  const parts = tzid.split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const name = parts.slice(i).join('/');
    // i nomi senza barra (CET, EST…) valgono solo se sono l'intero TZID
    if ((i === 0 || parts.length - i > 1) && isValidZone(name)) return name;
  }
  return null;
}

function parseOffset(value: string): number | null {
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?$/.exec(value.trim());
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 3_600_000 + Number(m[3]) * 60_000 + Number(m[4] ?? 0) * 1000) : null;
}

const onsetCache = new WeakMap<Observance, { year: number; list: number[] }>();

/** Cambi d'ora previsti da un blocco STANDARD/DAYLIGHT, almeno fino all'anno `year` (calcolati una volta sola). */
function onsets(o: Observance, year: number): number[] {
  const known = onsetCache.get(o);
  if (known && known.year >= year) return known.list;
  const upTo = year + 5;
  const list = [o.start, ...o.rdates];
  if (o.rule) {
    const until = o.rule.until;
    const limit = until ? until.wall + (until.utc ? o.from : 0) : Infinity;
    for (const t of ruleDates(o.start, o.rule, (w) => w > limit)) {
      if (new Date(t).getUTCFullYear() > upTo) break;
      list.push(t);
    }
  }
  onsetCache.set(o, { year: upTo, list });
  return list;
}

/** Offset (ms) in vigore per l'ora di calendario `wall` secondo le regole di un VTIMEZONE. */
export function offsetFrom(observances: Observance[], wall: number): number {
  let bestAt = -Infinity;
  let offset: number | null = null;
  let oldest = observances[0];
  const year = new Date(wall).getUTCFullYear();
  for (const o of observances) {
    if (o.start < oldest.start) oldest = o;
    for (const at of onsets(o, year)) {
      if (at <= wall && at > bestAt) {
        bestAt = at;
        offset = o.to;
      }
    }
  }
  return offset ?? oldest.from;
}

/** Istante UTC di un valore; le ore locali («floating»), le date e i fusi ignoti restano come scritti. */
export function toUtcMs(wall: number, v: Pick<DateValue, 'tzid'>, zones: Timezones): number {
  if (!v.tzid) return wall;
  const iana = ianaZone(v.tzid);
  if (iana) return zonedToUtcMs(wall, iana);
  const obs = zones.get(v.tzid);
  return obs?.length ? wall - offsetFrom(obs, wall) : wall;
}

export type ZoneMode = 'original' | 'local' | 'utc';

/** Vero se l'orario indica un istante preciso (e quindi si può convertire in un altro fuso). */
export function isAnchored(v: DateValue, zones: Timezones): boolean {
  return v.utc || (!!v.tzid && (ianaZone(v.tzid) !== null || zones.has(v.tzid)));
}

const wallFormats = new Map<string, Intl.DateTimeFormat>();

/** Ora di calendario di un istante in un fuso IANA. */
export function wallInZone(utc: number, zone: string): number {
  let f = wallFormats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    wallFormats.set(zone, f);
  }
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(utc)) p[part.type] = Number(part.value);
  return utcMs(p['year'], p['month'] - 1, p['day'], p['hour'], p['minute'], p['second']);
}

// ---- Calendario ----

function readEvent(c: Component, zones: Timezones): CalEvent | null {
  const startProp = first(c, 'DTSTART');
  const start = startProp ? parseDateValue(startProp.value, startProp.params['TZID'] ?? null) : null;
  if (!start) return null;
  const endProp = first(c, 'DTEND');
  const end = endProp ? parseDateValue(endProp.value, endProp.params['TZID'] ?? null) : null;
  const length = parseDuration(first(c, 'DURATION')?.value ?? '');
  let duration = start.dateOnly ? DAY : 0;
  if (end) duration = toUtcMs(end.wall, end, zones) - toUtcMs(start.wall, start, zones);
  else if (length !== null) duration = length;
  if (duration < 0 || (start.dateOnly && duration === 0)) duration = start.dateOnly ? DAY : 0;
  const rawRule = first(c, 'RRULE')?.value.trim() ?? '';
  const rule = rawRule ? parseRule(rawRule) : null;
  const recurrence = first(c, 'RECURRENCE-ID');
  return {
    uid: first(c, 'UID')?.value.trim() ?? '',
    title: textOf(c, 'SUMMARY'),
    location: textOf(c, 'LOCATION'),
    description: textOf(c, 'DESCRIPTION'),
    status: (first(c, 'STATUS')?.value ?? '').trim().toUpperCase(),
    start,
    duration,
    rule,
    rawRule,
    ruleUnsupported: !!rawRule && !rule,
    exdates: c.props.filter((p) => p.name === 'EXDATE').flatMap(dateValues),
    rdates: c.props.filter((p) => p.name === 'RDATE').flatMap(dateValues),
    recurrenceId: recurrence ? parseDateValue(recurrence.value, recurrence.params['TZID'] ?? null) : null,
  };
}

function readZones(cals: Component[]): Timezones {
  const zones: Timezones = new Map();
  for (const tz of cals.flatMap((c) => c.children).filter((c) => c.name === 'VTIMEZONE')) {
    const id = first(tz, 'TZID')?.value.trim();
    if (!id) continue;
    const list: Observance[] = [];
    for (const o of tz.children.filter((c) => c.name === 'STANDARD' || c.name === 'DAYLIGHT')) {
      const start = parseDateValue(first(o, 'DTSTART')?.value ?? '');
      const from = parseOffset(first(o, 'TZOFFSETFROM')?.value ?? '');
      const to = parseOffset(first(o, 'TZOFFSETTO')?.value ?? '');
      if (!start || from === null || to === null) continue;
      const raw = first(o, 'RRULE')?.value;
      list.push({ start: start.wall, from, to, rule: raw ? parseRule(raw) : null, rdates: o.props.filter((p) => p.name === 'RDATE').flatMap(dateValues).map((d) => d.wall) });
    }
    if (list.length) zones.set(id, list);
  }
  return zones;
}

export function parseCalendar(text: string): ParseResult {
  if (!text.trim()) return { ok: false, error: 'empty' };
  if (text.length > MAX_FILE_BYTES) return { ok: false, error: 'size' };
  const root = parseComponents(text);
  const cals = root.children.filter((c) => c.name === 'VCALENDAR');
  const loose = root.children.filter((c) => c.name === 'VEVENT');
  if (!cals.length && !loose.length) return { ok: false, error: 'notCalendar' };
  const zones = readZones(cals);
  const raw = [...loose, ...cals.flatMap((c) => c.children.filter((e) => e.name === 'VEVENT'))];
  if (!raw.length) return { ok: false, error: 'noEvents' };
  const events: CalEvent[] = [];
  let skipped = 0;
  for (const c of raw.slice(0, MAX_EVENTS)) {
    const e = readEvent(c, zones);
    if (e) events.push(e);
    else skipped++;
  }
  if (!events.length) return { ok: false, error: 'noEvents' };
  const ids = new Set(events.flatMap((e) => [e.start.tzid, ...e.exdates.map((d) => d.tzid)]).filter((z): z is string => !!z));
  const unknownZones = [...ids].filter((z) => !ianaZone(z) && !zones.has(z));
  events.sort((a, b) => toUtcMs(a.start.wall, a.start, zones) - toUtcMs(b.start.wall, b.start, zones));
  const name = cals.map((c) => textOf(c, 'X-WR-CALNAME')).find(Boolean) ?? '';
  return { ok: true, calendar: { name, events, zones, unknownZones, skipped, truncated: raw.length > MAX_EVENTS } };
}

/**
 * Prossimi `count` inizi (wall, nel fuso dell'evento) da `fromWall` in poi, senza le date escluse e le ricorrenze
 * sostituite da un altro evento con lo stesso UID. Per gli eventi singoli rende al più la data di inizio.
 */
export function occurrences(event: CalEvent, calendar: Calendar, fromWall: number, count: number): number[] {
  const zones = calendar.zones;
  const utcOf = (v: DateValue) => toUtcMs(v.wall, v, zones);
  const removed = [...event.exdates, ...calendar.events.filter((e) => e !== event && e.uid === event.uid && e.recurrenceId && !event.recurrenceId).map((e) => e.recurrenceId!)];
  const removedDays = new Set(removed.filter((v) => v.dateOnly).map((v) => v.wall));
  const removedInstants = new Set(removed.filter((v) => !v.dateOnly).map(utcOf));
  const excluded = (wall: number) =>
    removedDays.has(Math.floor(wall / DAY) * DAY) || (removedInstants.size > 0 && removedInstants.has(toUtcMs(wall, event.start, zones)));
  const extra = event.rdates
    .map((r) => (r.utc && event.start.tzid ? wallFrom(r.wall, event.start, zones) : r.wall))
    .filter((w) => w >= fromWall && !excluded(w));
  const out = new Set<number>();
  const rule = event.rule;
  if (rule) {
    const until = rule.until;
    const past = (wall: number): boolean => {
      if (!until) return false;
      if (until.dateOnly) return wall >= until.wall + DAY;
      return until.utc ? toUtcMs(wall, event.start, zones) > until.wall : wall > until.wall;
    };
    for (const wall of ruleDates(event.start.wall, rule, past)) {
      if (wall < fromWall || excluded(wall)) continue;
      out.add(wall);
      if (out.size >= count) break;
    }
  } else if (event.start.wall >= fromWall && !excluded(event.start.wall)) out.add(event.start.wall);
  for (const w of extra) out.add(w);
  return [...out].sort((a, b) => a - b).slice(0, count);
}

/** Ora di calendario, nel fuso dell'evento, di un istante UTC (seconda passata per i cambi d'ora). */
function wallFrom(utc: number, v: DateValue, zones: Timezones): number {
  const guess = utc + (utc - toUtcMs(utc, v, zones));
  return utc + (guess - toUtcMs(guess, v, zones));
}

// ---- Presentazione ----

export interface Shown {
  wall: number;
  /** Nome del fuso in cui è espresso l'orario; '' per date e ore locali. */
  zone: string;
}

/** Orario di un valore (o di un'occorrenza con lo stesso fuso) secondo il fuso scelto. */
export function shownAt(wall: number, v: DateValue, zones: Timezones, mode: ZoneMode, localZone: string): Shown {
  if (v.dateOnly || !isAnchored(v, zones)) return { wall, zone: v.tzid ?? '' };
  const utc = toUtcMs(wall, v, zones);
  if (mode === 'utc') return { wall: utc, zone: 'UTC' };
  if (mode === 'local') return { wall: wallInZone(utc, localZone), zone: localZone };
  return { wall, zone: v.utc ? 'UTC' : v.tzid! };
}

/** Inizio e fine mostrati di un'occorrenza; per tutto il giorno la fine è l'ultimo giorno compreso. */
export function shownSpan(wall: number, event: CalEvent, zones: Timezones, mode: ZoneMode, localZone: string): { start: Shown; end: Shown } {
  const start = shownAt(wall, event.start, zones, mode, localZone);
  if (event.start.dateOnly) return { start, end: { wall: wall + Math.max(DAY, event.duration) - DAY, zone: '' } };
  const v = event.start;
  if (!isAnchored(v, zones)) return { start, end: { wall: wall + event.duration, zone: start.zone } };
  // la durata è tempo trascorso: la fine si converte a parte, così un cambio d'ora nel mezzo non la sposta
  const utc = toUtcMs(wall, v, zones) + event.duration;
  const end = mode === 'utc' || (mode === 'original' && v.utc) ? utc : mode === 'local' ? wallInZone(utc, localZone) : wallFrom(utc, v, zones);
  return { start, end: { wall: end, zone: start.zone } };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** «AAAA-MM-GG» oppure «AAAA-MM-GG HH:MM». */
export function isoWall(wall: number, dateOnly: boolean): string {
  const d = new Date(wall);
  const date = `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return dateOnly ? date : `${date} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function matches(event: CalEvent, query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  return !q || [event.title, event.location, event.description].some((t) => t.toLocaleLowerCase().includes(q));
}

/** Cella CSV; il testo che un foglio di calcolo leggerebbe come formula è preceduto da un apostrofo. */
export function csvCell(value: string, separator: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return safe.includes('"') || safe.includes(separator) || /[\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: string[][], separator: string): string {
  return rows.map((r) => r.map((c) => csvCell(c, separator)).join(separator)).join('\r\n') + '\r\n';
}

// ---- Ricorrenza in parole ----

export type Translate = (key: string, params?: Record<string, string | number>) => string;

export function describeRule(rule: Rule, t: Translate, locale: string): string {
  const list = new Intl.ListFormat(locale, { type: 'conjunction' });
  const format = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' });
  const dayName = (d: number) => format({ weekday: 'long' }).format(utcMs(2023, 0, 1 + d)); // 1/1/2023 era domenica
  const monthName = (m: number) => format({ month: 'long' }).format(utcMs(2023, m - 1, 1));
  const ordinal = (n: number, feminine: boolean): string => {
    const g = feminine ? 'f' : 'm';
    if ((n >= 1 && n <= 5) || n === -1 || n === -2) return t(`icw.ord.${g}.${n}`);
    return t(`icw.ord.${g}.${n > 0 ? 'n' : 'fromEnd'}`, { n: Math.abs(n) });
  };
  const unit = rule.freq.toLowerCase();
  const parts = [rule.interval === 1 ? t(`icw.rule.${unit}`) : t(`icw.rule.${unit}N`, { n: rule.interval })];
  if (rule.byMonth.length) parts.push(t('icw.rule.months', { list: list.format(rule.byMonth.map(monthName)) }));
  if (rule.byMonthDay.length) {
    const days = rule.byMonthDay.map((d) => (d > 0 ? t('icw.rule.dayNumber', { n: d }) : d === -1 ? t('icw.rule.lastDay') : t('icw.rule.dayFromEnd', { n: -d })));
    parts.push(t('icw.rule.monthDays', { list: list.format(days) }));
  }
  if (rule.byDay.length) {
    const plain = rule.byDay.filter((b) => b.nth === 0).map((b) => dayName(b.day));
    const ranked = rule.byDay.filter((b) => b.nth !== 0).map((b) => `${ordinal(b.nth, b.day === 0)} ${dayName(b.day)}`);
    if (plain.length) parts.push(t(rule.byMonthDay.length ? 'icw.rule.onlyIf' : 'icw.rule.weekdays', { list: list.format(plain) }));
    if (ranked.length) parts.push(list.format(ranked));
  }
  if (rule.bySetPos.length) parts.push(t('icw.rule.setPos', { list: list.format(rule.bySetPos.map((p) => ordinal(p, true))) }));
  let text = parts.join(', ');
  if (rule.count !== null) text += `, ${rule.count === 1 ? t('icw.rule.once') : t('icw.rule.count', { n: rule.count })}`;
  else if (rule.until) text += `, ${t('icw.rule.until', { date: format({ dateStyle: 'long' }).format(rule.until.wall) })}`;
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}
