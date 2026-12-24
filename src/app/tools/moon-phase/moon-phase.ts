// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Fasi lunari da Meeus, «Astronomical Algorithms»: istanti delle fasi principali (cap. 49) e frazione
 * illuminata (cap. 48, formula ridotta). Gli istanti esposti sono in millisecondi UTC: la differenza
 * fra tempo dinamico e tempo universale (ΔT) è stimata con i polinomi di Espenak e Meeus.
 */
import { partsInZone, zonedToInstant } from '../timezone-converter/timezones';

export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;
export const SYNODIC_MONTH = 29.530588861;

const DAY = 86_400_000;
const RAD = Math.PI / 180;
const UNIX_JD = 2440587.5;

const sin = (deg: number) => Math.sin(deg * RAD);
const cos = (deg: number) => Math.cos(deg * RAD);

export type Quarter = 'new' | 'first' | 'full' | 'last';
const QUARTERS: readonly Quarter[] = ['new', 'first', 'full', 'last'];
export type PhaseName = Quarter | 'waxingCrescent' | 'waxingGibbous' | 'waningGibbous' | 'waningCrescent';

/** ΔT = TT − UT in secondi, per l'anno (con frazione) dato. */
export function deltaT(year: number): number {
  const poly = (t: number, c: number[]) => c.reduce((sum, k, i) => sum + k * t ** i, 0);
  if (year < 1920) return poly(year - 1900, [-2.79, 1.494119, -0.0598939, 0.0061966, -0.000197]);
  if (year < 1941) return poly(year - 1920, [21.2, 0.84493, -0.0761, 0.0020936]);
  if (year < 1961) return poly(year - 1950, [29.07, 0.407, -1 / 233, 1 / 2547]);
  if (year < 1986) return poly(year - 1975, [45.45, 1.067, -1 / 260, -1 / 718]);
  if (year < 2005) return poly(year - 2000, [63.86, 0.3345, -0.060374, 0.0017275, 0.000651814, 0.00002373599]);
  if (year < 2050) return poly(year - 2000, [62.92, 0.32217, 0.005589]);
  return -20 + 32 * ((year - 1820) / 100) ** 2 - 0.5628 * (2150 - year);
}

// termine: [coefficiente, potenza di E, multipli di M, M', F, Ω]
type Term = readonly [number, number, number, number, number, number?];

const NEW_TERMS: readonly Term[] = [
  [-0.4072, 0, 0, 1, 0], [0.17241, 1, 1, 0, 0], [0.01608, 0, 0, 2, 0], [0.01039, 0, 0, 0, 2], [0.00739, 1, -1, 1, 0],
  [-0.00514, 1, 1, 1, 0], [0.00208, 2, 2, 0, 0], [-0.00111, 0, 0, 1, -2], [-0.00057, 0, 0, 1, 2], [0.00056, 1, 1, 2, 0],
  [-0.00042, 0, 0, 3, 0], [0.00042, 1, 1, 0, 2], [0.00038, 1, 1, 0, -2], [-0.00024, 1, -1, 2, 0], [-0.00017, 0, 0, 0, 0, 1],
  [-0.00007, 0, 2, 1, 0], [0.00004, 0, 0, 2, -2], [0.00004, 0, 3, 0, 0], [0.00003, 0, 1, 1, -2], [0.00003, 0, 0, 2, 2],
  [-0.00003, 0, 1, 1, 2], [0.00003, 0, -1, 1, 2], [-0.00002, 0, -1, 1, -2], [-0.00002, 0, 1, 3, 0], [0.00002, 0, 0, 4, 0],
];
/** Per la luna piena cambiano solo i primi sette coefficienti. */
const FULL_FIRST = [-0.40614, 0.17302, 0.01614, 0.01043, 0.00734, -0.00515, 0.00209];
const FULL_TERMS: readonly Term[] = NEW_TERMS.map((t, i): Term => (i < FULL_FIRST.length ? [FULL_FIRST[i], t[1], t[2], t[3], t[4]] : t));

const QUARTER_TERMS: readonly Term[] = [
  [-0.62801, 0, 0, 1, 0], [0.17172, 1, 1, 0, 0], [-0.01183, 1, 1, 1, 0], [0.00862, 0, 0, 2, 0], [0.00804, 0, 0, 0, 2],
  [0.00454, 1, -1, 1, 0], [0.00204, 2, 2, 0, 0], [-0.0018, 0, 0, 1, -2], [-0.0007, 0, 0, 1, 2], [-0.0004, 0, 0, 3, 0],
  [-0.00034, 1, -1, 2, 0], [0.00032, 1, 1, 0, 2], [0.00032, 1, 1, 0, -2], [-0.00028, 2, 2, 1, 0], [0.00027, 1, 1, 2, 0],
  [-0.00017, 0, 0, 0, 0, 1], [-0.00005, 0, -1, 1, -2], [0.00004, 0, 0, 2, 2], [-0.00004, 0, 1, 1, 2], [0.00004, 0, -2, 1, 0],
  [0.00003, 0, 1, 1, -2], [0.00003, 0, 3, 0, 0], [0.00002, 0, 0, 2, -2], [0.00002, 0, -1, 1, 2], [-0.00002, 0, 1, 3, 0],
];

/** Argomenti planetari: [ampiezza in giorni, costante, variazione per lunazione]. */
const PLANETARY: readonly (readonly [number, number, number])[] = [
  [0.000325, 299.77, 0.107408], [0.000165, 251.88, 0.016321], [0.000164, 251.83, 26.651886], [0.000126, 349.42, 36.412478],
  [0.00011, 84.66, 18.206239], [0.000062, 141.74, 53.303771], [0.00006, 207.14, 2.453732], [0.000056, 154.84, 7.30686],
  [0.000047, 34.52, 27.261239], [0.000042, 207.19, 0.121824], [0.00004, 291.34, 1.844379], [0.000037, 161.72, 24.198154],
  [0.000035, 239.56, 25.513099], [0.000023, 331.55, 3.592518],
];

/** Giorno giuliano (tempo dinamico) della fase: k intero = nuova, +0,25 primo quarto, +0,5 piena, +0,75 ultimo quarto. */
export function phaseJde(k: number): number {
  const t = k / 1236.85;
  const quarter = (((Math.round(k * 4) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  let jde = 2451550.09766 + SYNODIC_MONTH * k + 0.00015437 * t ** 2 - 0.00000015 * t ** 3 + 0.00000000073 * t ** 4;
  const e = 1 - 0.002516 * t - 0.0000074 * t ** 2;
  const m = 2.5534 + 29.1053567 * k - 0.0000014 * t ** 2 - 0.00000011 * t ** 3;
  const mp = 201.5643 + 385.81693528 * k + 0.0107582 * t ** 2 + 0.00001238 * t ** 3 - 0.000000058 * t ** 4;
  const f = 160.7108 + 390.67050284 * k - 0.0016118 * t ** 2 - 0.00000227 * t ** 3 + 0.000000011 * t ** 4;
  const omega = 124.7746 - 1.56375588 * k + 0.0020672 * t ** 2 + 0.00000215 * t ** 3;
  const terms = quarter === 0 ? NEW_TERMS : quarter === 2 ? FULL_TERMS : QUARTER_TERMS;
  for (const [c, pe, a, b, d, o] of terms) jde += c * e ** pe * sin(a * m + b * mp + d * f + (o ?? 0) * omega);
  if (quarter === 1 || quarter === 3) {
    const w = 0.00306 - 0.00038 * e * cos(m) + 0.00026 * cos(mp) - 0.00002 * cos(mp - m) + 0.00002 * cos(mp + m) + 0.00002 * cos(2 * f);
    jde += quarter === 1 ? w : -w;
  }
  PLANETARY.forEach(([amp, base, rate], i) => {
    jde += amp * sin(base + rate * k - (i === 0 ? 0.009173 * t ** 2 : 0));
  });
  return jde;
}

const yearOf = (ms: number) => 1970 + ms / (365.2425 * DAY);

export interface PhaseEvent {
  type: Quarter;
  ms: number;
}

function phaseEvent(quarterIndex: number): PhaseEvent {
  const jde = phaseJde(quarterIndex / 4);
  const tt = (jde - UNIX_JD) * DAY;
  return { type: QUARTERS[((quarterIndex % 4) + 4) % 4], ms: tt - deltaT(yearOf(tt)) * 1000 };
}

/** Indice (in quarti di lunazione dal gennaio 2000) di una fase sicuramente precedente a `ms`. */
const indexBefore = (ms: number) => Math.floor((yearOf(ms) - 2000) * 12.3685) * 4 - 8;

/** Le prime `count` fasi principali dopo `ms`. */
export function nextPhases(ms: number, count: number): PhaseEvent[] {
  const out: PhaseEvent[] = [];
  for (let i = indexBefore(ms); out.length < count; i++) {
    const event = phaseEvent(i);
    if (event.ms > ms) out.push(event);
  }
  return out;
}

function previousPhase(ms: number, wanted?: Quarter): PhaseEvent {
  let found: PhaseEvent | null = null;
  for (let i = indexBefore(ms); ; i++) {
    const event = phaseEvent(i);
    if (event.ms > ms) break;
    if (!wanted || event.type === wanted) found = event;
  }
  return found!;
}

/** Frazione illuminata del disco (0…1). */
export function illumination(ms: number): number {
  const tt = ms + deltaT(yearOf(ms)) * 1000;
  const t = (tt / DAY + UNIX_JD - 2451545) / 36525;
  const d = 297.8501921 + 445267.1114034 * t - 0.0018819 * t ** 2 + t ** 3 / 545868;
  const m = 357.5291092 + 35999.0502909 * t - 0.0001536 * t ** 2;
  const mp = 134.9633964 + 477198.8675055 * t + 0.0087414 * t ** 2;
  const i = 180 - d - 6.289 * sin(mp) + 2.1 * sin(m) - 1.274 * sin(2 * d - mp) - 0.658 * sin(2 * d) - 0.214 * sin(2 * mp) - 0.11 * sin(d);
  return (1 + cos(i)) / 2;
}

/** Età della Luna: giorni trascorsi dall'ultima luna nuova. */
export function moonAge(ms: number): number {
  return (ms - previousPhase(ms, 'new').ms) / DAY;
}

const BETWEEN: Record<Quarter, PhaseName> = { new: 'waxingCrescent', first: 'waxingGibbous', full: 'waningGibbous', last: 'waningCrescent' };
const WAXING: readonly PhaseName[] = ['new', 'waxingCrescent', 'first', 'waxingGibbous'];

export const isWaxing = (name: PhaseName): boolean => WAXING.includes(name);

export interface YMD {
  y: number;
  m: number;
  d: number;
}

/** "2026-12-24" → parti; null se la data non esiste o è fuori dall'intervallo ammesso. */
export function parseDate(text: string): YMD | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (y < MIN_YEAR || y > MAX_YEAR) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? { y, m, d } : null;
}

export function formatDate({ y, m, d }: YMD): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Data e ora locali del fuso → istante; ora vuota = mezzogiorno; null se non valide. */
export function instantOf(dateText: string, timeText: string, zone: string): number | null {
  const date = parseDate(dateText);
  const time = /^(\d{2}):(\d{2})$/.exec(timeText || '12:00');
  if (!date || !time) return null;
  const h = Number(time[1]);
  const mi = Number(time[2]);
  return h < 24 && mi < 60 ? zonedToInstant(zone, { ...date, h, mi }).ms : null;
}

/** Stessa data un numero di mesi più avanti o indietro (il 31 gennaio + 1 mese = 28 o 29 febbraio). */
export function addMonths({ y, m, d }: YMD, months: number): YMD {
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth() + 1;
  return { y: year, m: month, d: Math.min(d, new Date(Date.UTC(year, month, 0)).getUTCDate()) };
}

/**
 * Fase di un giorno civile: il nome di una fase principale solo nel giorno in cui avviene,
 * altrimenti la fase intermedia in cui si trova la Luna.
 */
export function dayPhase(date: YMD, zone: string): { name: PhaseName; event: PhaseEvent | null } {
  const start = zonedToInstant(zone, { ...date, h: 0, mi: 0 }).ms;
  const next = new Date(Date.UTC(date.y, date.m - 1, date.d + 1));
  const end = zonedToInstant(zone, { y: next.getUTCFullYear(), m: next.getUTCMonth() + 1, d: next.getUTCDate(), h: 0, mi: 0 }).ms;
  const [event] = nextPhases(start - 1, 1);
  if (event.ms < end) return { name: event.type, event };
  return { name: BETWEEN[previousPhase(start).type], event: null };
}

export interface CalendarDay {
  date: YMD;
  name: PhaseName;
  event: PhaseEvent | null;
  /** Frazione illuminata a mezzogiorno. */
  fraction: number;
}

/** Settimane del mese, da lunedì; null per le caselle di altri mesi. */
export function monthCalendar(y: number, m: number, zone: string): (CalendarDay | null)[][] {
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (CalendarDay | null)[] = Array.from({ length: offset }, () => null);
  for (let d = 1; d <= length; d++) {
    const date = { y, m, d };
    cells.push({ date, ...dayPhase(date, zone), fraction: illumination(zonedToInstant(zone, { ...date, h: 12, mi: 0 }).ms) });
  }
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** Data e ora locali "YYYY-MM-DD" / "HH:MM" dell'istante nel fuso. */
export function localFields(ms: number, zone: string): { date: string; time: string } {
  const p = partsInZone(ms, zone);
  return { date: formatDate(p), time: `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}` };
}

/**
 * Contorno SVG della parte illuminata di un disco di centro (50, 50) e raggio 48: semicerchio dal lato
 * illuminato più l'arco di ellisse del terminatore. `litRight`: a destra la Luna crescente vista da nord.
 */
export function moonPath(fraction: number, litRight: boolean): string {
  const k = Math.min(1, Math.max(0, fraction));
  const rx = Math.round(48 * Math.abs(1 - 2 * k) * 100) / 100;
  const outer = litRight ? 1 : 0;
  // meno di metà: il terminatore piega verso il lato illuminato; più di metà: verso quello in ombra
  const inner = k < 0.5 ? 1 - outer : outer;
  return `M50 2A48 48 0 0 ${outer} 50 98A${rx} 48 0 0 ${inner} 50 2Z`;
}
