// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura di «Dividi immagine»: calcolo delle tessere, ordine e nomi dei file. */

export type SplitMode = 'grid' | 'size';
export const SPLIT_MODES: readonly SplitMode[] = ['grid', 'size'];
/** `reading`: 01 in alto a sinistra. `posting`: 01 in basso a destra, cioè la prima da pubblicare su un profilo. */
export type Order = 'reading' | 'posting';
export const ORDERS: readonly Order[] = ['reading', 'posting'];
export type OutFormat = 'png' | 'jpeg';
export const OUT_FORMATS: readonly OutFormat[] = ['png', 'jpeg'];
export const MIME: Record<OutFormat, string> = { png: 'image/png', jpeg: 'image/jpeg' };

export const MAX_PIXELS = 40_000_000;
export const MAX_TILES = 400;
export const MAX_SIDE_COUNT = 50;
export const MAX_TILE_PX = 20_000;
/** Righe dei preset «griglia profilo» 3×N. */
export const PROFILE_ROWS: readonly number[] = [1, 2, 3, 4];

export interface Tile {
  /** Riga e colonna, da 0. */
  row: number;
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SplitSettings {
  mode: SplitMode;
  cols: number;
  rows: number;
  tileW: number;
  tileH: number;
}

export type PlanError = 'count' | 'size' | 'tooSmall' | 'tooMany';
export type Plan = { ok: true; cols: number; rows: number; tiles: Tile[] } | { ok: false; error: PlanError };

const isCount = (n: number, max: number): boolean => Number.isInteger(n) && n >= 1 && n <= max;

/** Confini di `parts` fette di `total` pixel: larghezze che differiscono al massimo di 1, somma esatta. */
export function evenCuts(total: number, parts: number): number[] {
  return Array.from({ length: parts + 1 }, (_, i) => Math.floor((i * total) / parts));
}

/** Confini di fette lunghe `size`: l'ultima prende il resto. */
export function fixedCuts(total: number, size: number): number[] {
  const cuts: number[] = [];
  for (let p = 0; p < total; p += size) cuts.push(p);
  cuts.push(total);
  return cuts;
}

/** Tessere di un'immagine `width`×`height`, in ordine di lettura. Nessun pixel è perso né ripetuto. */
export function planSplit(width: number, height: number, s: SplitSettings): Plan {
  let xs: number[];
  let ys: number[];
  if (s.mode === 'grid') {
    if (!isCount(s.cols, MAX_SIDE_COUNT) || !isCount(s.rows, MAX_SIDE_COUNT)) return { ok: false, error: 'count' };
    if (s.cols > width || s.rows > height) return { ok: false, error: 'tooSmall' };
    if (s.cols * s.rows > MAX_TILES) return { ok: false, error: 'tooMany' };
    xs = evenCuts(width, s.cols);
    ys = evenCuts(height, s.rows);
  } else {
    if (!isCount(s.tileW, MAX_TILE_PX) || !isCount(s.tileH, MAX_TILE_PX)) return { ok: false, error: 'size' };
    // il conteggio si controlla prima di costruire gli elenchi
    if (Math.ceil(width / s.tileW) * Math.ceil(height / s.tileH) > MAX_TILES) return { ok: false, error: 'tooMany' };
    xs = fixedCuts(width, s.tileW);
    ys = fixedCuts(height, s.tileH);
  }
  const tiles: Tile[] = [];
  for (let row = 0; row < ys.length - 1; row++) {
    for (let col = 0; col < xs.length - 1; col++) {
      tiles.push({ row, col, x: xs[col], y: ys[row], w: xs[col + 1] - xs[col], h: ys[row + 1] - ys[row] });
    }
  }
  return { ok: true, cols: xs.length - 1, rows: ys.length - 1, tiles };
}

/** Numero (da 1) della tessera di indice `index` (ordine di lettura) su `count`. */
export function tileNumber(index: number, count: number, order: Order): number {
  return order === 'posting' ? count - index : index + 1;
}

export function baseName(original: string, fallback: string): string {
  return original.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '').trim() || fallback;
}

/** `foto-03-r1c3.png`: il numero ha gli zeri davanti, così l'ordine alfabetico è quello voluto. */
export function tileName(base: string, tile: Tile, index: number, count: number, order: Order, format: OutFormat): string {
  const pad = Math.max(2, String(count).length);
  const n = String(tileNumber(index, count, order)).padStart(pad, '0');
  return `${base}-${n}-r${tile.row + 1}c${tile.col + 1}.${format === 'jpeg' ? 'jpg' : 'png'}`;
}

/** Intervallo di larghezze e altezze delle tessere, es. `333–334`. */
export function sizeRange(values: readonly number[]): string {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? String(min) : `${min}–${max}`;
}
