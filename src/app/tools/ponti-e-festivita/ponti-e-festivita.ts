// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Calendario delle festività italiane e dei ponti di un anno. Logica pura, senza Angular: le date sono numeri
 * interi di giorni dal 1970-01-01 (UTC), come in `workdays.ts`, da cui arrivano Pasqua e l'elenco delle
 * festività nazionali (nessuna regola duplicata). Indicativo: ferie e giorni di chiusura dipendono dal contratto.
 */
import { DayNo, easter, fromDayNo, nationalHolidays, toDayNo, toIso, weekday } from '../calcolo-giorni-lavorativi/workdays';

export type { DayNo };

/** Anni per cui esiste una pagina: dall'anno di build fino a quest'ultimo (se l'anno di build +2 non lo supera). */
export const LAST_FIXED_YEAR = 2030;
/** Anni in avanti, oltre quello in corso, che hanno sempre una pagina. */
export const YEARS_AHEAD = 2;
/** Massimo di giorni di ferie considerati in una combinazione. */
export const MAX_LEAVE = 8;

/** Chiave stabile (per traduzioni e UID) di ogni festività nazionale di `workdays.ts`, dal nome italiano. */
const HOLIDAY_KEYS: Readonly<Record<string, string>> = {
  Capodanno: 'capodanno',
  Epifania: 'epifania',
  Pasqua: 'pasqua',
  "Lunedì dell'Angelo": 'pasquetta',
  'Festa della Liberazione': 'liberazione',
  'Festa del Lavoro': 'lavoro',
  'Festa della Repubblica': 'repubblica',
  'Assunzione (Ferragosto)': 'ferragosto',
  "San Francesco d'Assisi": 'san-francesco',
  Ognissanti: 'ognissanti',
  'Immacolata Concezione': 'immacolata',
  Natale: 'natale',
  'Santo Stefano': 'santo-stefano',
};

/** Tutte le chiavi possibili, nell'ordine del calendario (per i dizionari e i test). */
export const HOLIDAY_KEY_LIST: readonly string[] = [
  'capodanno',
  'epifania',
  'pasqua',
  'pasquetta',
  'liberazione',
  'lavoro',
  'repubblica',
  'ferragosto',
  'san-francesco',
  'ognissanti',
  'immacolata',
  'natale',
  'santo-stefano',
];

export interface YearHoliday {
  day: DayNo;
  iso: string;
  /** Nome italiano ufficiale. */
  name: string;
  /** Chiave stabile (vedi HOLIDAY_KEYS). */
  key: string;
  /** 0 = domenica … 6 = sabato. */
  weekday: number;
  /** Cade di sabato o di domenica. */
  weekend: boolean;
}

export const isWeekend = (d: DayNo): boolean => {
  const w = weekday(d);
  return w === 0 || w === 6;
};

/** Anno valido per le pagine: intero di 4 cifre nel calendario gregoriano. */
export function isValidYear(y: number): boolean {
  return Number.isInteger(y) && y >= 1583 && y <= 9999;
}

/** Elenco degli anni con pagina, dall'anno di build: l'anno in corso, i due successivi e poi fino al 2030. */
export function pageYears(buildYear: number): number[] {
  const last = Math.max(buildYear + YEARS_AHEAD, LAST_FIXED_YEAR);
  const years: number[] = [];
  for (let y = buildYear; y <= last; y++) years.push(y);
  return years;
}

/** Anno (numero) di un giorno AAAA-MM-GG; NaN se il formato non è quello. */
export function yearOfIso(iso: string): number {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Number(iso.slice(0, 4)) : NaN;
}

/** Festività dell'anno con giorno della settimana, in ordine di data; `weekend` segna quelle di sabato o domenica. */
export function yearHolidays(year: number): YearHoliday[] {
  return nationalHolidays(year).map((h) => {
    const key = HOLIDAY_KEYS[h.name];
    if (!key) throw new Error(`Festività senza chiave: ${h.name}`);
    const w = weekday(h.day);
    return { day: h.day, iso: toIso(h.day), name: h.name, key, weekday: w, weekend: w === 0 || w === 6 };
  });
}

/** Insieme dei giorni festivi (festività nazionali) dell'anno, dei due vicini compresi: serve ai ponti a cavallo d'anno. */
function holidaySet(year: number): Set<DayNo> {
  const set = new Set<DayNo>();
  for (const y of [year - 1, year, year + 1]) {
    if (isValidYear(y)) for (const h of nationalHolidays(y)) set.add(h.day);
  }
  return set;
}

/** Giorno di Pasqua dell'anno. */
export function easterDay(year: number): DayNo {
  const e = easter(year);
  return toDayNo(year, e.m, e.d);
}

/** Un periodo libero: da `start` a `end` compresi, con i giorni di ferie da prendere in mezzo. */
export interface Bridge {
  start: DayNo;
  end: DayNo;
  /** Giorni di ferie da prendere (feriali non festivi dentro il periodo), in ordine. */
  leave: DayNo[];
  /** Giorni di ferie. */
  leaveCount: number;
  /** Giorni liberi consecutivi totali (weekend, festività e ferie). */
  free: number;
  /** Giorni liberi per ogni giorno di ferie. */
  ratio: number;
  /** Chiavi delle festività dell'anno comprese nel periodo. */
  holidays: string[];
}

/**
 * Tutti i periodi liberi "massimali" che contengono almeno una festività dell'anno e richiedono da 1 a `maxLeave`
 * giorni di ferie: ogni periodo parte e finisce in un giorno già libero (weekend o festa), è preceduto e seguito da
 * un giorno lavorativo e contiene i feriali da coprire con le ferie. Una festa di domenica da sola non è un ponte
 * (0 giorni di ferie). Le feste a cavallo d'anno (24 dicembre – 6 gennaio) usano le festività dell'anno vicino.
 */
export function allBridges(year: number, maxLeave: number = MAX_LEAVE): Bridge[] {
  const hols = holidaySet(year);
  const own = yearHolidays(year);
  const ownDays = new Set(own.map((h) => h.day));
  // due feste possono cadere nello stesso giorno (Pasqua 2038 e 25 aprile): un giorno, più chiavi
  const keysOf = new Map<DayNo, string[]>();
  for (const h of own) keysOf.set(h.day, [...(keysOf.get(h.day) ?? []), h.key]);
  const isOff = (d: DayNo): boolean => isWeekend(d) || hols.has(d);
  const lo = toDayNo(year, 1, 1) - 16;
  const hi = toDayNo(year, 12, 31) + 16;
  const out: Bridge[] = [];
  for (let s = lo; s <= hi; s++) {
    if (!isOff(s) || isOff(s - 1)) continue; // inizio massimale: il giorno prima è lavorativo
    let leave = 0;
    const leaveDays: DayNo[] = [];
    // si prolunga il periodo giorno per giorno; si registra ogni fine possibile (un giorno già libero)
    for (let e = s; e <= hi; e++) {
      if (isOff(e)) {
        if (leave >= 1 && !isOff(e + 1)) {
          const inside = [...ownDays].filter((d) => d >= s && d <= e).sort((a, b) => a - b);
          if (inside.length) {
            out.push({
              start: s,
              end: e,
              leave: [...leaveDays],
              leaveCount: leave,
              free: e - s + 1,
              ratio: (e - s + 1) / leave,
              holidays: inside.flatMap((d) => keysOf.get(d) ?? []),
            });
          }
        }
      } else {
        leave++;
        if (leave > maxLeave) break;
        leaveDays.push(e);
      }
    }
  }
  return out;
}

/**
 * Combinazioni "N giorni di ferie → M giorni liberi": per ogni N da 1 a `maxLeave` il periodo che dà più giorni
 * liberi (a parità, il primo dell'anno). Solo gli N per cui esiste un periodo.
 */
export function leaveCombinations(year: number, maxLeave: number = MAX_LEAVE): Bridge[] {
  const best = new Map<number, Bridge>();
  for (const b of allBridges(year, maxLeave)) {
    const cur = best.get(b.leaveCount);
    if (!cur || b.free > cur.free || (b.free === cur.free && b.start < cur.start)) best.set(b.leaveCount, b);
  }
  return [...best.values()].sort((a, b) => a.leaveCount - b.leaveCount);
}

/**
 * I ponti migliori dell'anno: ordinati per giorni liberi per giorno di ferie, poi per giorni liberi totali, poi per
 * data. Periodi che si sovrappongono a uno già scelto sono saltati (restano nelle combinazioni).
 */
export function bestBridges(year: number, limit = 8): Bridge[] {
  const sorted = allBridges(year).sort((a, b) => b.ratio - a.ratio || b.free - a.free || a.start - b.start);
  const chosen: Bridge[] = [];
  for (const b of sorted) {
    if (chosen.length >= limit) break;
    if (chosen.some((c) => b.start <= c.end && c.start <= b.end)) continue;
    chosen.push(b);
  }
  return chosen;
}

/** Il ponte "classico": festa di martedì o giovedì = 1 giorno di ferie (lunedì o venerdì) per 4 giorni liberi. */
export interface ClassicBridge {
  holiday: YearHoliday;
  /** Il giorno di ferie da prendere. */
  leave: DayNo;
  start: DayNo;
  end: DayNo;
  free: number;
}

/**
 * Feste di martedì o giovedì (ponte da 1 giorno di ferie per 4 liberi). Se il lunedì (o il venerdì) è già festivo
 * non serve alcun giorno di ferie e non è un ponte. Le feste di domenica e di sabato non sono ponti.
 */
export function classicBridges(year: number): ClassicBridge[] {
  const hols = holidaySet(year);
  const out: ClassicBridge[] = [];
  for (const h of yearHolidays(year)) {
    if (h.weekday !== 2 && h.weekday !== 4) continue;
    const leave = h.weekday === 2 ? h.day - 1 : h.day + 1;
    if (hols.has(leave)) continue;
    // martedì: sabato, domenica, lunedì (ferie), martedì; giovedì: giovedì, venerdì (ferie), sabato, domenica
    const start = h.weekday === 2 ? h.day - 3 : h.day;
    out.push({ holiday: h, leave, start, end: start + 3, free: 4 });
  }
  return out;
}

/** Come una festività si inserisce nella settimana: serve alla nota accanto a ogni festa. */
export type HolidayKind = 'saturday' | 'sunday' | 'long' | 'bridge' | 'midweek' | 'linked';

/**
 * Tipo di una festività: `saturday`/`sunday` (nessun giorno in più), `long` (lunedì o venerdì: weekend lungo senza ferie),
 * `bridge` (martedì o giovedì: 1 giorno di ferie per 4 liberi), `linked` (martedì o giovedì ma già legata al fine settimana
 * da un'altra festa: nessuna ferie), `midweek` (mercoledì: 2 giorni di ferie per 5 liberi).
 */
export function holidayKind(h: YearHoliday, year: number): HolidayKind {
  if (h.weekday === 6) return 'saturday';
  if (h.weekday === 0) return 'sunday';
  if (h.weekday === 1 || h.weekday === 5) return 'long';
  if (h.weekday === 3) return 'midweek';
  return classicBridges(year).some((b) => b.holiday.key === h.key && b.holiday.day === h.day) ? 'bridge' : 'linked';
}

export interface MonthWorkdays {
  month: number;
  /** Giorni da lunedì a venerdì. */
  weekdays: number;
  /** Festività che cadono in un giorno da lunedì a venerdì. */
  holidaysOnWeekdays: number;
  /** Giorni lavorativi: lunedì-venerdì meno le festività. */
  workdays: number;
}

/** Giorni lavorativi (lunedì-venerdì meno le festività nazionali) per ciascun mese dell'anno e totale. */
export function workdaysByMonth(year: number): { months: MonthWorkdays[]; total: Omit<MonthWorkdays, 'month'> } {
  const hols = new Set(nationalHolidays(year).map((h) => h.day));
  const months: MonthWorkdays[] = [];
  for (let m = 1; m <= 12; m++) {
    const first = toDayNo(year, m, 1);
    const next = m === 12 ? toDayNo(year + 1, 1, 1) : toDayNo(year, m + 1, 1);
    let weekdays = 0;
    let holidaysOnWeekdays = 0;
    for (let d = first; d < next; d++) {
      if (isWeekend(d)) continue;
      weekdays++;
      if (hols.has(d)) holidaysOnWeekdays++;
    }
    months.push({ month: m, weekdays, holidaysOnWeekdays, workdays: weekdays - holidaysOnWeekdays });
  }
  const total = months.reduce(
    (a, x) => ({
      weekdays: a.weekdays + x.weekdays,
      holidaysOnWeekdays: a.holidaysOnWeekdays + x.holidaysOnWeekdays,
      workdays: a.workdays + x.workdays,
    }),
    { weekdays: 0, holidaysOnWeekdays: 0, workdays: 0 },
  );
  return { months, total };
}

/** Numero di giorni dell'anno (365 o 366). */
export function daysInYear(year: number): number {
  return toDayNo(year + 1, 1, 1) - toDayNo(year, 1, 1);
}

/** Anno bisestile gregoriano. */
export const isLeapYear = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

// ---------------------------------------------------------------------------------------------------------------
// Esportazione .ics

/** Dominio degli UID: stabili, così reimportare il file aggiorna gli eventi invece di duplicarli. */
export const ICS_UID_DOMAIN = 'tools.rrstudio.app';

const ymd = (d: DayNo): string => toIso(d).replaceAll('-', '');

/** Testo di un valore ICS (RFC 5545 §3.3.11): barre, punti e virgola, virgole e a capo con escape. */
export function icsEscape(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Piega una riga a 75 ottetti (UTF-8) come richiede RFC 5545 §3.1: a capo con CRLF e uno spazio all'inizio. */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
      limit = 74; // la riga di continuazione comincia con uno spazio
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

export interface IcsOptions {
  year: number;
  /** Titolo dell'evento per una festività (già nella lingua voluta). */
  summary: (h: YearHoliday) => string;
  /** Nome del calendario. */
  calendarName: string;
  /** Descrizione dell'evento (facoltativa). */
  description?: (h: YearHoliday) => string;
}

/**
 * File .ics (RFC 5545) con le festività dell'anno: eventi di un giorno intero (DTEND = giorno dopo), liberi
 * (TRANSP:TRANSPARENT), UID stabili `festivita-<anno>-<chiave>@tools.rrstudio.app` e DTSTAMP fisso (1° gennaio
 * dell'anno): lo stesso anno dà sempre lo stesso file. Righe chiuse da CRLF.
 */
export function buildIcs(o: IcsOptions): string {
  const stamp = `${String(o.year).padStart(4, '0')}0101T000000Z`;
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//rrstudio Tools//Ponti e festivita//IT',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${icsEscape(o.calendarName)}`,
  ];
  for (const h of yearHolidays(o.year)) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:festivita-${o.year}-${h.key}@${ICS_UID_DOMAIN}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(h.day)}`,
      `DTEND;VALUE=DATE:${ymd(h.day + 1)}`,
      `SUMMARY:${icsEscape(o.summary(h))}`,
    );
    const desc = o.description?.(h);
    if (desc) lines.push(`DESCRIPTION:${icsEscape(desc)}`);
    lines.push('TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

/** Mese (1-12) e giorno di un DayNo, per le etichette. */
export const monthDay = (d: DayNo): { m: number; d: number } => {
  const x = fromDayNo(d);
  return { m: x.m, d: x.d };
};
