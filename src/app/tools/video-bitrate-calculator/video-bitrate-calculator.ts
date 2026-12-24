// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Peso ↔ bitrate ↔ durata di video e audio. Logica pura. Bitrate in bit/s (1 kbps = 1000 bit/s), pesi in byte.
 * L'overhead del contenitore è la percentuale che si aggiunge ai flussi: file = flussi × (1 + overhead).
 */

export const SIZE_UNITS = { MB: 1e6, MiB: 2 ** 20, GB: 1e9, GiB: 2 ** 30, TB: 1e12, TiB: 2 ** 40 } as const;
export type SizeUnit = keyof typeof SIZE_UNITS;
export const SIZE_UNIT_IDS = Object.keys(SIZE_UNITS) as SizeUnit[];

export const RATE_UNITS = { kbps: 1e3, Mbps: 1e6 } as const;
export type RateUnit = keyof typeof RATE_UNITS;

export const MAX_TRACKS = 16;
export const MAX_OVERHEAD = 50;

/** Somma dei bit/s dei flussi audio (kbps per traccia). */
export function audioBitsPerSecond(kbps: readonly number[]): number {
  return kbps.reduce((s, k) => s + k * 1000, 0);
}

const factor = (overheadPercent: number): number => 1 + overheadPercent / 100;

/** Byte di un file con questi flussi (bit/s in tutto) e durata. */
export function fileSize(bitsPerSecond: number, seconds: number, overheadPercent: number): number {
  return (bitsPerSecond * seconds * factor(overheadPercent)) / 8;
}

/** Bit/s disponibili per il video perché il file stia in `bytes`; zero o meno se l'audio da solo non ci sta. */
export function videoBitrateFor(bytes: number, seconds: number, audioBps: number, overheadPercent: number): number {
  return (bytes * 8) / factor(overheadPercent) / seconds - audioBps;
}

/** Secondi che stanno in `bytes` con quei flussi. */
export function durationFor(bytes: number, bitsPerSecond: number, overheadPercent: number): number {
  return (bytes * 8) / factor(overheadPercent) / bitsPerSecond;
}

/** Secondi da ore, minuti e secondi scritti (vuoto = 0); null se non sono numeri validi o la somma è zero. */
export function toSeconds(hours: number | null, minutes: number | null, seconds: number | null): number | null {
  if (hours === null || minutes === null || seconds === null) return null;
  if (hours < 0 || minutes < 0 || seconds < 0) return null;
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 && total <= 1e9 ? total : null;
}

/** «h:mm:ss», per difetto: è il tempo che sta davvero nello spazio. */
export function clockText(seconds: number): string {
  // il margine assorbe il rumore della virgola mobile (3599,9999999 → 3600)
  const t = Math.floor(seconds + 1e-6);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(t / 3600)}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
}
