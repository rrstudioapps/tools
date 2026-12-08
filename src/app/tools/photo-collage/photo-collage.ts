// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura del collage: geometrie dei layout, adattamento delle foto e dimensioni di esportazione. */

export const MIN_PHOTOS = 2;
export const MAX_PHOTOS = 9;
export const MIN_SIDE = 256;
export const MAX_SIDE = 4096;
export const DEFAULT_SIDE = 2048;
/** Lato lungo dell'anteprima a schermo. */
export const PREVIEW_SIDE = 900;

export type LayoutId = 'grid' | 'rows' | 'cols' | 'main-left' | 'main-top';
export const LAYOUT_IDS: readonly LayoutId[] = ['grid', 'rows', 'cols', 'main-left', 'main-top'];

export type RatioId = '1:1' | '4:5' | '16:9' | '9:16' | 'a4';
export const RATIO_IDS: readonly RatioId[] = ['1:1', '4:5', '16:9', '9:16', 'a4'];
/** Larghezza / altezza di ogni proporzione (A4 in verticale). */
export const RATIOS: Record<RatioId, number> = { '1:1': 1, '4:5': 4 / 5, '16:9': 16 / 9, '9:16': 9 / 16, a4: 210 / 297 };

export type FitMode = 'fill' | 'contain';
export type ExportFormat = 'png' | 'jpeg' | 'webp';
export const FORMAT_MIME: Record<ExportFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

export interface CollageSettings {
  layout: LayoutId;
  ratio: RatioId;
  /** Spaziatura in percentuale del lato corto (0-10), vale anche per il bordo esterno. */
  gap: number;
  /** Raggio degli angoli in percentuale del lato corto (0-25). */
  radius: number;
  bg: string;
  fit: FitMode;
}

export const DEFAULT_SETTINGS: CollageSettings = { layout: 'grid', ratio: '1:1', gap: 2, radius: 0, bg: '#ffffff', fit: 'fill' };
export const LIMITS = { gap: { min: 0, max: 10 }, radius: { min: 0, max: 25 }, quality: { min: 10, max: 100 } } as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const isLayoutId = (v: unknown): v is LayoutId => typeof v === 'string' && (LAYOUT_IDS as readonly string[]).includes(v);
export const isRatioId = (v: unknown): v is RatioId => typeof v === 'string' && (RATIO_IDS as readonly string[]).includes(v);
export const isHexColor = (v: string): boolean => /^#[0-9a-f]{6}$/i.test(v);

export function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Layout disponibili per il numero di foto: «principale + altre» richiede almeno 3 foto. */
export function availableLayouts(n: number): LayoutId[] {
  if (n < MIN_PHOTOS) return ['grid'];
  return n >= 3 ? [...LAYOUT_IDS] : ['grid', 'rows', 'cols'];
}

/** Layout davvero usato: se quello scelto non va bene per il numero di foto si ricade sulla griglia. */
export function effectiveLayout(layout: LayoutId, n: number): LayoutId {
  return availableLayouts(n).includes(layout) ? layout : 'grid';
}

/** Colonne di una griglia con n foto: la più vicina a un quadrato. */
export function gridColumns(n: number): number {
  return Math.max(1, Math.ceil(Math.sqrt(n)));
}

/** Divide un rettangolo in `count` parti uguali in orizzontale (o in verticale) separate da `gap`. */
function split(r: Rect, count: number, gap: number, axis: 'h' | 'v'): Rect[] {
  const out: Rect[] = [];
  const total = (axis === 'h' ? r.w : r.h) - gap * (count - 1);
  const size = total / count;
  for (let i = 0; i < count; i++) {
    const off = i * (size + gap);
    out.push(axis === 'h' ? { x: r.x + off, y: r.y, w: size, h: r.h } : { x: r.x, y: r.y + off, w: r.w, h: size });
  }
  return out;
}

/** Spaziatura in pixel per una tela di w×h. */
export function gapPixels(w: number, h: number, gapPct: number): number {
  return (Math.min(w, h) * gapPct) / 100;
}

/**
 * Celle del collage (una per foto, nell'ordine) dentro una tela w×h, con spaziatura `gap` (px)
 * anche sul bordo esterno. Con n = 0 ritorna un elenco vuoto.
 */
export function computeCells(layout: LayoutId, n: number, w: number, h: number, gapPx: number): Rect[] {
  if (n <= 0) return [];
  // la spaziatura non supera il 10% del lato corto (il massimo dell'interfaccia): così le celle restano sempre positive
  const gap = Math.max(0, Math.min(gapPx, Math.min(w, h) * 0.1));
  const area: Rect = { x: gap, y: gap, w: Math.max(1, w - 2 * gap), h: Math.max(1, h - 2 * gap) };
  const kind = effectiveLayout(layout, n);
  if (n === 1) return [area];
  switch (kind) {
    case 'rows':
      return split(area, n, gap, 'v');
    case 'cols':
      return split(area, n, gap, 'h');
    case 'main-left': {
      const mainW = (area.w - gap) * 0.6;
      const side = split({ x: area.x + mainW + gap, y: area.y, w: area.w - mainW - gap, h: area.h }, n - 1, gap, 'v');
      return [{ x: area.x, y: area.y, w: mainW, h: area.h }, ...side];
    }
    case 'main-top': {
      // le prime n-1 foto in una riga in alto, l'ultima larga sotto
      const topH = (area.h - gap) * 0.4;
      const top = split({ x: area.x, y: area.y, w: area.w, h: topH }, n - 1, gap, 'h');
      return [...top, { x: area.x, y: area.y + topH + gap, w: area.w, h: area.h - topH - gap }];
    }
    default: {
      const cols = gridColumns(n);
      const rowCount = Math.ceil(n / cols);
      const rows = split(area, rowCount, gap, 'v');
      const out: Rect[] = [];
      rows.forEach((row, i) => {
        const inRow = Math.min(cols, n - i * cols);
        out.push(...split(row, inRow, gap, 'h'));
      });
      return out;
    }
  }
}

export interface Placement {
  /** Parte della sorgente da disegnare. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Dove disegnarla nella tela. */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/** «riempi»: ritaglia al centro la sorgente per coprire la cella; «contieni»: la rimpicciolisce per farla stare intera. */
export function placePhoto(srcW: number, srcH: number, cell: Rect, fit: FitMode): Placement {
  if (srcW <= 0 || srcH <= 0 || cell.w <= 0 || cell.h <= 0) return { sx: 0, sy: 0, sw: Math.max(srcW, 0), sh: Math.max(srcH, 0), dx: cell.x, dy: cell.y, dw: 0, dh: 0 };
  const srcRatio = srcW / srcH;
  const cellRatio = cell.w / cell.h;
  if (fit === 'fill') {
    let sw = srcW;
    let sh = srcH;
    if (srcRatio > cellRatio) sw = srcH * cellRatio;
    else sh = srcW / cellRatio;
    return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh, dx: cell.x, dy: cell.y, dw: cell.w, dh: cell.h };
  }
  let dw = cell.w;
  let dh = cell.h;
  if (srcRatio > cellRatio) dh = cell.w / srcRatio;
  else dw = cell.h * srcRatio;
  return { sx: 0, sy: 0, sw: srcW, sh: srcH, dx: cell.x + (cell.w - dw) / 2, dy: cell.y + (cell.h - dh) / 2, dw, dh };
}

/** Dimensioni (interi) della tela: il lato lungo vale `maxSide` (limitato a 256-4096). */
export function canvasSize(ratio: RatioId, maxSide: number): { w: number; h: number } {
  const side = clampInt(maxSide, MIN_SIDE, MAX_SIDE, DEFAULT_SIDE);
  const r = RATIOS[ratio];
  return r >= 1 ? { w: side, h: Math.max(1, Math.round(side / r)) } : { w: Math.max(1, Math.round(side * r)), h: side };
}

/** Raggio degli angoli in pixel per una cella: mai oltre metà del suo lato corto. */
export function cornerRadius(w: number, h: number, radiusPct: number, cell: Rect): number {
  return Math.min((Math.min(w, h) * radiusPct) / 100, Math.min(cell.w, cell.h) / 2);
}

/** Sposta l'elemento da `from` a `from + delta` (limitato ai bordi); ritorna una nuova lista. */
export function moveItem<T>(list: readonly T[], from: number, delta: number): T[] {
  const to = Math.min(list.length - 1, Math.max(0, from + delta));
  const out = [...list];
  if (from < 0 || from >= out.length || to === from) return out;
  const [it] = out.splice(from, 1);
  out.splice(to, 0, it);
  return out;
}

export function extensionFor(mime: string): string {
  return mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
}
