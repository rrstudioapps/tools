// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { offsetMinutes, partsInZone } from '../timezone-converter/timezones';

/**
 * Cronometro e orologio mondiale. Il cronometro non conta tick: memorizza l'istante di avvio (`performance.now()`) e il tempo
 * già accumulato, e il tempo trascorso è sempre una differenza, quindi non perde nulla se la scheda va in background.
 * Per i fusi orari si riusano le funzioni Intl di `timezone-converter`. Logica pura, senza Angular.
 */

// --- cronometro -----------------------------------------------------------------------------------------------------

export interface Watch {
  /** Millisecondi accumulati fino all'ultima pausa. */
  accumulated: number;
  /** Istante (ms, stessa scala di `now`) dell'ultimo avvio; `null` se fermo. */
  startedAt: number | null;
}

export const WATCH_ZERO: Watch = { accumulated: 0, startedAt: null };

export const MAX_LAPS = 500;

export function elapsedMs(w: Watch, now: number): number {
  return w.accumulated + (w.startedAt === null ? 0 : Math.max(0, now - w.startedAt));
}

export function startWatch(w: Watch, now: number): Watch {
  return w.startedAt === null ? { accumulated: w.accumulated, startedAt: now } : w;
}

export function pauseWatch(w: Watch, now: number): Watch {
  return w.startedAt === null ? w : { accumulated: elapsedMs(w, now), startedAt: null };
}

/** Tempo come `mm:ss.cc` o, da un'ora in su, `h:mm:ss.cc`. I centesimi si troncano (non si arrotondano). */
export function formatStopwatch(ms: number): string {
  const cs = Math.floor(Math.max(0, ms) / 10);
  const c = cs % 100;
  const total = Math.floor(cs / 100);
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${h > 0 ? h + ':' : ''}${two(m)}:${two(s)}.${two(c)}`;
}

export interface Lap {
  n: number;
  /** Tempo totale al momento del giro. */
  totalMs: number;
  /** Intervallo dal giro precedente. */
  lapMs: number;
  best: boolean;
  worst: boolean;
}

/** Dai tempi totali registrati agli intervalli; il migliore e il peggiore si segnano solo con almeno due giri. */
export function buildLaps(totals: readonly number[]): Lap[] {
  const laps = totals.map((t, i) => ({ n: i + 1, totalMs: t, lapMs: t - (i === 0 ? 0 : totals[i - 1]), best: false, worst: false }));
  if (laps.length >= 2) {
    const min = Math.min(...laps.map((l) => l.lapMs));
    const max = Math.max(...laps.map((l) => l.lapMs));
    if (min !== max) {
      for (const l of laps) {
        l.best = l.lapMs === min;
        l.worst = l.lapMs === max;
      }
    }
  }
  return laps;
}

/** CSV dei giri: giro, intervallo e totale formattati, più i millisecondi esatti. `headers` sono i nomi delle colonne. */
export function lapsToCsv(laps: readonly Lap[], headers: readonly [string, string, string, string, string]): string {
  const esc = (s: string): string => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const rows = laps.map((l) => [String(l.n), formatStopwatch(l.lapMs), formatStopwatch(l.totalMs), String(l.lapMs), String(l.totalMs)].join(','));
  return [headers.map(esc).join(','), ...rows].join('\n') + '\n';
}

// --- orologio mondiale ----------------------------------------------------------------------------------------------

export const MAX_ZONES = 12;
/** Elenco di partenza (modificabile dall'utente). */
export const DEFAULT_ZONES: readonly string[] = ['Europe/Rome', 'America/New_York', 'Asia/Tokyo'];

const two = (n: number): string => String(n).padStart(2, '0');

/** Ora del fuso come `HH:MM:SS` (24 ore). */
export function formatClock(ms: number, tz: string): string {
  const p = partsInZone(ms, tz);
  return `${two(p.h)}:${two(p.mi)}:${two(p.s)}`;
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/** Data del fuso nella lingua, con il giorno della settimana (es. "dom 15 mar"). */
export function formatZoneDate(ms: number, tz: string, locale: string): string {
  const key = `${locale}|${tz}`;
  let f = dateFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' });
    dateFormatters.set(key, f);
  }
  return f.format(ms);
}

/** Differenza in minuti tra l'ora del fuso e quella del fuso di riferimento (positiva se il fuso è più avanti). */
export function diffMinutes(tz: string, refTz: string, ms: number): number {
  return offsetMinutes(tz, ms) - offsetMinutes(refTz, ms);
}

/** `+5:30`, `-1:00`, `+0:00`. */
export function formatDiff(min: number): string {
  const a = Math.abs(min);
  return `${min < 0 ? '-' : '+'}${Math.floor(a / 60)}:${two(a % 60)}`;
}

/** Differenza di giorno di calendario rispetto al fuso di riferimento: -1 ieri, 0 stesso giorno, 1 domani. */
export function dayOffset(ms: number, tz: string, refTz: string): number {
  const day = (z: string): number => {
    const p = partsInZone(ms, z);
    return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 86_400_000);
  };
  return day(tz) - day(refTz);
}

/** Giorno (dalle 6 alle 19:59) o notte, in base all'ora locale del fuso. */
export function isDaytime(ms: number, tz: string): boolean {
  const h = partsInZone(ms, tz).h;
  return h >= 6 && h < 20;
}

/** Aggiunge un fuso all'elenco (senza doppioni e nel limite di `MAX_ZONES`). */
export function addZone(zones: readonly string[], tz: string): string[] {
  if (zones.includes(tz) || zones.length >= MAX_ZONES) return [...zones];
  return [...zones, tz];
}

export function removeZone(zones: readonly string[], tz: string): string[] {
  return zones.filter((z) => z !== tz);
}
