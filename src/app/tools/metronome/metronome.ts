// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export const MIN_BPM = 30;
export const MAX_BPM = 300;
export const MAX_BEATS = 16;
export const SUBDIVISIONS = [1, 2, 3, 4] as const;
/** Oltre questa pausa (ms) fra due tocchi il tap tempo ricomincia: a 30 BPM un battito dura 2 secondi. */
export const TAP_RESET_MS = 2500;
/** Numero di tocchi recenti su cui si fa la media. */
export const TAP_KEEP = 6;

/** Accento di un battito: forte, normale, muto. */
export type Level = 'a' | 'n' | 'm';
/** Suono di un singolo colpo: i tre livelli più la suddivisione. */
export type Sound = Level | 's';

export interface Config {
  bpm: number;
  beats: number;
  sub: number;
  accents: readonly Level[];
}

/** Prossimo colpo da programmare, nel tempo dell'AudioContext (secondi). */
export interface Cursor {
  time: number;
  beat: number;
  sub: number;
}

export interface Click extends Cursor {
  sound: Sound;
}

export function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Accenti portati a `beats` elementi: quelli esistenti restano, i nuovi sono normali. */
export function resizeAccents(accents: readonly Level[], beats: number): Level[] {
  return Array.from({ length: beats }, (_, i) => accents[i] ?? 'n');
}

export function parseAccents(text: string, beats: number): Level[] {
  const levels = [...text].map((c): Level => (c === 'a' || c === 'm' ? c : 'n'));
  return resizeAccents(levels, beats);
}

/** Forte → normale → muto → forte. */
export function nextLevel(level: Level): Level {
  return level === 'a' ? 'n' : level === 'n' ? 'm' : 'a';
}

/** Durata in secondi di una suddivisione. */
export function clickInterval(bpm: number, sub: number): number {
  return 60 / bpm / sub;
}

function advance(c: Cursor, cfg: Config): Cursor {
  const time = c.time + clickInterval(cfg.bpm, cfg.sub);
  let beat = c.beat;
  let sub = c.sub + 1;
  if (sub >= cfg.sub) {
    sub = 0;
    beat++;
  }
  if (beat >= cfg.beats) beat = 0;
  return { time, beat, sub };
}

/**
 * Colpi da programmare fino a `now + horizon`. I colpi ormai passati (scheda rallentata dal browser) vengono saltati
 * mantenendo la griglia del tempo, per non suonarli tutti insieme.
 */
export function collectClicks(cursor: Cursor, now: number, horizon: number, cfg: Config): { clicks: Click[]; cursor: Cursor } {
  // battiti o suddivisioni ridotti mentre suona: la posizione rientra nella battuta
  let c: Cursor = { time: cursor.time, beat: cursor.beat < cfg.beats ? cursor.beat : 0, sub: cursor.sub < cfg.sub ? cursor.sub : 0 };
  while (c.time < now) c = advance(c, cfg);
  const clicks: Click[] = [];
  while (c.time < now + horizon) {
    const level = cfg.accents[c.beat] ?? 'n';
    clicks.push({ ...c, sound: level === 'm' ? 'm' : c.sub > 0 ? 's' : level });
    c = advance(c, cfg);
  }
  return { clicks, cursor: c };
}

/** Aggiunge un tocco (ms) alla serie; dopo una pausa lunga la serie ricomincia. */
export function addTap(taps: readonly number[], at: number): number[] {
  const last = taps[taps.length - 1];
  if (last !== undefined && (at - last > TAP_RESET_MS || at <= last)) return [at];
  return [...taps, at].slice(-TAP_KEEP);
}

/** BPM dalla media degli intervalli; null con meno di due tocchi. */
export function tapBpm(taps: readonly number[]): number | null {
  if (taps.length < 2) return null;
  const mean = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
  return clampInt(60_000 / mean, MIN_BPM, MAX_BPM, MIN_BPM);
}
