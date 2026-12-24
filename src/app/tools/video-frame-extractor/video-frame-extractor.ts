// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Istanti da estrarre, misure in uscita e nomi dei file. I tempi sono in secondi. */

export const MAX_FRAMES = 300;
export const MAX_OUTPUT_BYTES = 400 * 1024 * 1024;
export const MAX_FRAME_PIXELS = 33_200_000;
export const MAX_SHEET_PIXELS = 32_000_000;
export const MAX_SHEET_SIDE = 16_384;
export const LIMITS = {
  every: { min: 0.05, max: 3600 },
  fps: { min: 1, max: 240 },
  width: { min: 0, max: 7680 },
  cols: { min: 1, max: 12 },
  rows: { min: 1, max: 25 },
  cell: { min: 80, max: 1280 },
  quality: { min: 10, max: 100 },
} as const;
/** Spazio fra le celle del foglio di anteprime e attorno. */
export const SHEET_GAP = 8;

/** «12», «12,5», «1:02.5» o «1:02:03»: secondi, oppure null se non è un tempo. */
export function parseTime(text: string): number | null {
  const parts = text.trim().replace(',', '.').split(':');
  if (parts.length > 3) return null;
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const last = i === parts.length - 1;
    if (!(last ? /^(\d+(\.\d*)?|\.\d+)$/ : /^\d+$/).test(parts[i])) return null;
    const v = Number(parts[i]);
    if (i > 0 && v >= 60) return null;
    total = total * 60 + v;
  }
  return total;
}

/** h:mm:ss.mmm (le ore solo se servono), con il separatore decimale dato. */
export function formatTime(seconds: number, decimal: '.' | ',' = '.'): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor(ms / 60_000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const two = (v: number) => String(v).padStart(2, '0');
  return `${h ? `${h}:${two(m)}` : m}:${two(s)}${decimal}${String(ms % 1000).padStart(3, '0')}`;
}

/** Ultimo istante a cui si può chiedere un fotogramma: alla fine esatta alcuni browser non disegnano nulla. */
export const clampTime = (t: number, duration: number): number => Math.min(Math.max(0, t), Math.max(0, duration - 0.001));

export type PlanError = 'time' | 'range' | 'every' | 'count';

/** Un fotogramma ogni `every` secondi da `start` a `end` (vuoti = inizio e fine del video). */
export function intervalTimes(start: string, end: string, every: number, duration: number): number[] | PlanError {
  const a = start.trim() === '' ? 0 : parseTime(start);
  const b = end.trim() === '' ? duration : parseTime(end);
  if (a === null || b === null) return 'time';
  const to = Math.min(b, duration);
  if (a >= to) return 'range';
  if (!(every >= LIMITS.every.min && every <= LIMITS.every.max)) return 'every';
  // la tolleranza assorbe l'errore dei decimali: (1 - 0) / 0.1 deve dare 10 passi
  const steps = Math.floor((to - a) / every + 1e-9);
  // l'istante che coincide con la fine del video non ha un fotogramma proprio
  const count = a + steps * every >= duration - 1e-6 ? steps : steps + 1;
  if (count > MAX_FRAMES) return 'count';
  return Array.from({ length: count }, (_, i) => clampTime(a + i * every, duration));
}

/** `count` istanti al centro di altrettante parti uguali del video: si evitano i neri di testa e coda. */
export function sheetTimes(duration: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => clampTime(((i + 0.5) * duration) / count, duration));
}

/** Misure in uscita: larghezza richiesta (0 = originale), senza mai ingrandire. */
export function outputSize(width: number, height: number, maxWidth: number): { width: number; height: number } {
  const w = maxWidth > 0 ? Math.min(width, maxWidth) : width;
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round((height * w) / width)) };
}

export interface Sheet {
  width: number;
  height: number;
  cells: { x: number; y: number }[];
}

export function sheetLayout(cols: number, rows: number, w: number, h: number): Sheet | 'size' {
  const width = cols * (w + SHEET_GAP) + SHEET_GAP;
  const height = rows * (h + SHEET_GAP) + SHEET_GAP;
  if (width > MAX_SHEET_SIDE || height > MAX_SHEET_SIDE || width * height > MAX_SHEET_PIXELS) return 'size';
  return {
    width,
    height,
    cells: Array.from({ length: cols * rows }, (_, i) => ({ x: SHEET_GAP + (i % cols) * (w + SHEET_GAP), y: SHEET_GAP + Math.floor(i / cols) * (h + SHEET_GAP) })),
  };
}

export const baseName = (name: string, fallback: string): string => name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\\/:*?"<>|]/g, '_').trim() || fallback;

/** Nome con l'istante, ordinabile: video-00h01m02s500.png. */
export function frameName(base: string, seconds: number, ext: 'png' | 'jpg'): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const n = (v: number, len = 2) => String(v).padStart(len, '0');
  return `${base}-${n(Math.floor(ms / 3_600_000))}h${n(Math.floor(ms / 60_000) % 60)}m${n(Math.floor(ms / 1000) % 60)}s${n(ms % 1000, 3)}.${ext}`;
}
