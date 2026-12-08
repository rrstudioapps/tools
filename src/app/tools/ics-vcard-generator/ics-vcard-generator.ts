// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura: eventi iCalendar (RFC 5545) e biglietti da visita vCard 3.0/4.0 (RFC 2426, RFC 6350). */

export type Freq = 'none' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type RepeatEnd = 'never' | 'count' | 'until';
export type VcardVersion = '3.0' | '4.0';
export type PhoneType = 'cell' | 'work' | 'home' | 'fax';
export type EmailType = 'work' | 'home' | 'other';
export type AddressType = 'work' | 'home';

export const FREQS: readonly Freq[] = ['none', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
export const REMINDERS = ['none', '0', '5', '10', '15', '30', '60', '120', '1440', '2880', '10080'] as const;
export const ZONES = [
  'floating', 'UTC', 'Europe/Rome', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid', 'Europe/Lisbon',
  'Europe/Athens', 'Europe/Moscow', 'Africa/Cairo', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Bangkok',
  'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Seoul', 'Australia/Sydney', 'Pacific/Auckland', 'America/New_York',
  'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Toronto', 'America/Mexico_City', 'America/Sao_Paulo',
] as const;

export const MAX_TITLE = 200;
export const MAX_LOCATION = 300;
export const MAX_DESCRIPTION = 5000;
export const MAX_NAME = 100;
export const MAX_NOTE = 2000;
export const MAX_URL = 500;
export const MAX_ENTRIES = 5;

// ---------------------------------------------------------------------------------------------------------------
// Testo: escape e piegatura

/** Toglie i caratteri di controllo (tranne l'a capo) e unifica gli a capo in `\n`. */
export function cleanText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '');
}

/** Escape di un valore TEXT (RFC 5545 §3.3.11 e RFC 6350 §3.4): `\`, `;`, `,` e a capo. */
export function escapeText(s: string): string {
  return cleanText(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

const encoder = new TextEncoder();

/**
 * Piega una riga a 75 ottetti UTF-8 (RFC 5545 §3.1): le righe di continuazione iniziano con uno spazio, che conta
 * nei 75. Non spezza mai un carattere a metà. Restituisce le righe unite da CRLF (senza CRLF finale).
 */
export function foldLine(line: string): string {
  const out: string[] = [];
  let cur = '';
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (curBytes + n > limit) {
      out.push(cur);
      cur = ' ';
      curBytes = 1;
      limit = 75;
    }
    cur += ch;
    curBytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

/** Righe → file: ogni riga è piegata e termina con CRLF. */
export function joinLines(lines: string[]): string {
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** Hash testuale stabile (cyrb53) in esadecimale: dà un UID uguale per lo stesso evento, così reimportarlo non lo duplica. */
export function hashHex(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------------------------------------------
// Date e fusi orari

interface Wall {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
}

function parseDate(text: string): { y: number; mo: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2200) return null;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? { y, mo, d } : null;
}

function parseTime(text: string): { h: number; mi: number } | null {
  const m = /^(\d{2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [h, mi] = [Number(m[1]), Number(m[2])];
  return h < 24 && mi < 60 ? { h, mi } : null;
}

const p2 = (n: number) => String(n).padStart(2, '0');

/** Millisecondi «da orologio a muro»: i campi data/ora letti come se fossero UTC. */
function wallMs(w: Wall): number {
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi);
}

/** aaaammggThhmmss da millisecondi (campi UTC). */
function stamp(ms: number): string {
  const t = new Date(ms);
  return `${t.getUTCFullYear()}${p2(t.getUTCMonth() + 1)}${p2(t.getUTCDate())}T${p2(t.getUTCHours())}${p2(t.getUTCMinutes())}${p2(t.getUTCSeconds())}`;
}

function dateStamp(ms: number): string {
  return stamp(ms).slice(0, 8);
}

export function isValidZone(zone: string): boolean {
  if (zone === 'floating' || zone === 'UTC') return true;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone.length <= 64;
  } catch {
    return false;
  }
}

/** Scarto in minuti del fuso rispetto a UTC all'istante dato. */
function offsetMinutes(zone: string, utcMs: number): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p: Record<string, number> = {};
  for (const part of dtf.formatToParts(new Date(utcMs))) if (part.type !== 'literal') p[part.type] = Number(part.value);
  const asUtc = Date.UTC(p['year'], p['month'] - 1, p['day'], p['hour'], p['minute'], p['second']);
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/** Ora locale del fuso → istante UTC in millisecondi (due passaggi per gestire il cambio dell'ora). */
export function zonedToUtcMs(ms: number, zone: string): number {
  const first = ms - offsetMinutes(zone, ms) * 60000;
  return ms - offsetMinutes(zone, first) * 60000;
}

// ---------------------------------------------------------------------------------------------------------------
// Evento

export interface EventInput {
  title: string;
  location: string;
  description: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  /** `floating` (ora locale di chi apre il file), `UTC` o un nome IANA. */
  zone: string;
  /** `none` o minuti prima dell'inizio. */
  reminder: string;
  freq: Freq;
  interval: string;
  repeatEnd: RepeatEnd;
  count: string;
  until: string;
}

export type EventError =
  | 'title' | 'startDate' | 'startTime' | 'endDate' | 'endTime' | 'endBefore' | 'zone' | 'reminder' | 'interval' | 'count'
  | 'until' | 'untilBefore' | 'tooLong';

export type Built = { ok: true; text: string } | { ok: false; errors: string[] };

function triggerOf(minutes: number): string {
  if (minutes === 0) return 'PT0S';
  if (minutes % 1440 === 0) return `-P${minutes / 1440}D`;
  if (minutes % 60 === 0) return `-PT${minutes / 60}H`;
  return `-PT${minutes}M`;
}

/**
 * Costruisce il file .ics di un evento. `nowMs` è l'istante di creazione (DTSTAMP). Con un fuso o con UTC l'orario
 * è scritto in UTC (suffisso Z), senza bisogno di VTIMEZONE; «floating» resta ora locale di chi apre il file.
 */
export function buildEvent(input: EventInput, nowMs: number): Built {
  const errors: EventError[] = [];
  const title = cleanText(input.title).trim();
  if (title === '') errors.push('title');
  if (title.length > MAX_TITLE || input.location.length > MAX_LOCATION || input.description.length > MAX_DESCRIPTION) errors.push('tooLong');
  if (!isValidZone(input.zone)) errors.push('zone');
  if (!(REMINDERS as readonly string[]).includes(input.reminder)) errors.push('reminder');

  const sd = parseDate(input.startDate);
  if (!sd) errors.push('startDate');
  const st = input.allDay ? { h: 0, mi: 0 } : parseTime(input.startTime);
  if (!input.allDay && !st) errors.push('startTime');
  let interval = 1;
  if (input.freq !== 'none' && input.interval.trim() !== '') {
    if (/^\d{1,2}$/.test(input.interval.trim()) && Number(input.interval) >= 1) interval = Number(input.interval);
    else errors.push('interval');
  }
  let count = 0;
  if (input.freq !== 'none' && input.repeatEnd === 'count') {
    count = /^\d+$/.test(input.count.trim()) ? Number(input.count) : 0;
    if (count < 1 || count > 999) errors.push('count');
  }
  const ud = input.freq !== 'none' && input.repeatEnd === 'until' ? parseDate(input.until) : null;
  if (input.freq !== 'none' && input.repeatEnd === 'until' && !ud) errors.push('until');

  // fine: tutto il giorno = ultimo giorno incluso; altrimenti istante di fine
  let startWall: number | null = null;
  let endWall: number | null = null;
  if (sd && st) {
    startWall = wallMs({ ...sd, ...st });
    if (input.allDay) {
      const ed = input.endDate.trim() === '' ? sd : parseDate(input.endDate);
      if (!ed) errors.push('endDate');
      else {
        endWall = Date.UTC(ed.y, ed.mo - 1, ed.d);
        if (endWall < startWall) errors.push('endBefore');
      }
    } else if (input.endDate.trim() === '' && input.endTime.trim() === '') {
      endWall = startWall + 3_600_000;
    } else {
      const ed = input.endDate.trim() === '' ? sd : parseDate(input.endDate);
      const et = input.endTime.trim() === '' ? st : parseTime(input.endTime);
      if (!ed) errors.push('endDate');
      if (!et) errors.push('endTime');
      if (ed && et) {
        endWall = wallMs({ ...ed, ...et });
        if (endWall <= startWall) errors.push('endBefore');
      }
    }
    if (ud && Date.UTC(ud.y, ud.mo - 1, ud.d) < Date.UTC(sd.y, sd.mo - 1, sd.d)) errors.push('untilBefore');
  }
  if (errors.length > 0 || startWall === null || endWall === null || !sd) return { ok: false, errors };

  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//rrstudio//Tools ICS and vCard generator//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT'];
  const uid = hashHex([title, input.location, input.startDate, input.startTime, input.allDay, input.zone].join('|'));
  lines.push(`UID:${uid}@tools.rrstudio.app`, `DTSTAMP:${stamp(nowMs)}Z`);

  const timed = (wall: number): string => {
    if (input.zone === 'floating') return stamp(wall);
    if (input.zone === 'UTC') return stamp(wall) + 'Z';
    return stamp(zonedToUtcMs(wall, input.zone)) + 'Z';
  };
  let untilValue = '';
  if (ud) {
    const endOfDay = Date.UTC(ud.y, ud.mo - 1, ud.d, 23, 59, 59);
    untilValue = input.allDay ? dateStamp(endOfDay) : input.zone === 'floating' ? stamp(endOfDay) : stamp(input.zone === 'UTC' ? endOfDay : zonedToUtcMs(endOfDay, input.zone)) + 'Z';
  }
  if (input.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${dateStamp(startWall)}`, `DTEND;VALUE=DATE:${dateStamp(endWall + 86_400_000)}`);
  } else {
    lines.push(`DTSTART:${timed(startWall)}`, `DTEND:${timed(endWall)}`);
  }
  lines.push(`SUMMARY:${escapeText(title)}`);
  if (input.location.trim()) lines.push(`LOCATION:${escapeText(input.location.trim())}`);
  if (input.description.trim()) lines.push(`DESCRIPTION:${escapeText(input.description.trim())}`);
  if (input.freq !== 'none') {
    let rule = `RRULE:FREQ=${input.freq}`;
    if (interval > 1) rule += `;INTERVAL=${interval}`;
    if (input.repeatEnd === 'count') rule += `;COUNT=${count}`;
    else if (input.repeatEnd === 'until') rule += `;UNTIL=${untilValue}`;
    lines.push(rule);
  }
  if (input.reminder !== 'none') {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(title)}`, `TRIGGER:${triggerOf(Number(input.reminder))}`, 'END:VALARM');
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return { ok: true, text: joinLines(lines) };
}

// ---------------------------------------------------------------------------------------------------------------
// Contatto

export interface ContactInput {
  version: VcardVersion;
  given: string;
  family: string;
  org: string;
  title: string;
  phones: { type: PhoneType; value: string }[];
  emails: { type: EmailType; value: string }[];
  addressType: AddressType;
  street: string;
  city: string;
  region: string;
  postcode: string;
  country: string;
  url: string;
  note: string;
}

export type ContactError = 'name' | 'phone' | 'email' | 'url' | 'tooLong' | 'tooMany';

export function isPhone(v: string): boolean {
  return /^\+?[\d\s().\-/]+$/.test(v) && /\d/.test(v) && v.length <= 30;
}

export function isEmail(v: string): boolean {
  return /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+$/.test(v) && v.length <= 254;
}

/** Indirizzo web: senza schema si aggiunge https://; solo http, https e simili senza spazi. */
export function normalizeUrl(v: string): string | null {
  const t = v.trim();
  if (t === '' || /[\s<>"]/.test(t) || /[\u0000-\u001f]/.test(t)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withScheme);
    return /^(https?|ftp):$/.test(u.protocol) && u.hostname.includes('.') ? withScheme : null;
  } catch {
    return null;
  }
}

export function formattedName(c: Pick<ContactInput, 'given' | 'family' | 'org'>): string {
  const full = [c.given.trim(), c.family.trim()].filter(Boolean).join(' ');
  return cleanText(full || c.org).trim();
}

export function buildContact(input: ContactInput): Built {
  const errors: ContactError[] = [];
  const v4 = input.version === '4.0';
  const fn = formattedName(input);
  if (fn === '') errors.push('name');
  const texts = [input.given, input.family, input.org, input.title, input.street, input.city, input.region, input.postcode, input.country];
  if (texts.some((t) => t.length > MAX_NAME * 2) || input.note.length > MAX_NOTE) errors.push('tooLong');
  const phones = input.phones.filter((p) => p.value.trim() !== '');
  const emails = input.emails.filter((e) => e.value.trim() !== '');
  if (phones.length > MAX_ENTRIES || emails.length > MAX_ENTRIES) errors.push('tooMany');
  if (phones.some((p) => !isPhone(p.value.trim()))) errors.push('phone');
  if (emails.some((e) => !isEmail(e.value.trim()))) errors.push('email');
  const url = input.url.trim() === '' ? '' : normalizeUrl(input.url);
  if (url === null || (url !== '' && url.length > MAX_URL)) errors.push('url');
  if (errors.length > 0) return { ok: false, errors };

  const type = (t: string) => (v4 ? t.toLowerCase() : t.toUpperCase());
  const lines = ['BEGIN:VCARD', `VERSION:${input.version}`];
  lines.push(`N:${escapeText(input.family.trim())};${escapeText(input.given.trim())};;;`, `FN:${escapeText(fn)}`);
  if (input.org.trim()) lines.push(`ORG:${escapeText(input.org.trim())}`);
  if (input.title.trim()) lines.push(`TITLE:${escapeText(input.title.trim())}`);
  for (const p of phones) lines.push(`TEL;TYPE=${type(p.type)}:${p.value.trim().replace(/\s+/g, ' ')}`);
  for (const e of emails) {
    const t = v4 ? (e.type === 'other' ? '' : `;TYPE=${type(e.type)}`) : `;TYPE=INTERNET${e.type === 'other' ? '' : ',' + type(e.type)}`;
    lines.push(`EMAIL${t}:${e.value.trim()}`);
  }
  const adr = [input.street, input.city, input.region, input.postcode, input.country].map((s) => escapeText(s.trim()));
  if (adr.some(Boolean)) lines.push(`ADR;TYPE=${type(input.addressType)}:;;${adr.join(';')}`);
  if (url) lines.push(`URL:${url}`);
  if (input.note.trim()) lines.push(`NOTE:${escapeText(input.note.trim())}`);
  lines.push('END:VCARD');
  return { ok: true, text: joinLines(lines) };
}
