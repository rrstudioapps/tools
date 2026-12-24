// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura di «Confronta immagini»: disposizione, differenza per pixel e immagine risultante. */

export type View = 'slider' | 'overlay' | 'diff';
export const VIEWS: readonly View[] = ['slider', 'overlay', 'diff'];
/** Immagini di misure diverse: allineate in alto a sinistra, centrate, o B adattata alle misure di A. */
export type Align = 'corner' | 'center' | 'scale';
export const ALIGNS: readonly Align[] = ['corner', 'center', 'scale'];

/** Limite per ciascuna immagine e per la tela di confronto (memoria del browser). */
export const MAX_PIXELS = 16_000_000;

export interface Size {
  width: number;
  height: number;
}
export interface Placement {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Layout extends Size {
  a: Placement;
  b: Placement;
}

export function layout(a: Size, b: Size, align: Align): Layout {
  if (align === 'scale') {
    const full = { x: 0, y: 0, w: a.width, h: a.height };
    return { width: a.width, height: a.height, a: full, b: full };
  }
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const place = (s: Size): Placement => ({
    x: align === 'center' ? Math.floor((width - s.width) / 2) : 0,
    y: align === 'center' ? Math.floor((height - s.height) / 2) : 0,
    w: s.width,
    h: s.height,
  });
  return { width, height, a: place(a), b: place(b) };
}

export interface Diff {
  /** 1 dove il pixel è diverso. */
  mask: Uint8Array;
  different: number;
  /** Pixel coperti da almeno una delle due immagini. */
  total: number;
  /** Rettangolo che racchiude le differenze. */
  box: Placement | null;
}

const inside = (p: Placement, x: number, y: number): boolean => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h;

/**
 * `a` e `b` sono buffer RGBA grandi quanto la tela. Un pixel è diverso se un canale (alpha compresa)
 * si scosta più di `threshold` (0-255), oppure se lo copre una sola delle due immagini.
 */
export function compare(a: Uint8ClampedArray, b: Uint8ClampedArray, l: Layout, threshold: number): Diff {
  const mask = new Uint8Array(l.width * l.height);
  let different = 0;
  let total = 0;
  let minX = l.width;
  let minY = l.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < l.height; y++) {
    for (let x = 0; x < l.width; x++) {
      const inA = inside(l.a, x, y);
      const inB = inside(l.b, x, y);
      if (!inA && !inB) continue;
      total++;
      const p = y * l.width + x;
      const i = p * 4;
      const same =
        inA && inB &&
        Math.abs(a[i] - b[i]) <= threshold &&
        Math.abs(a[i + 1] - b[i + 1]) <= threshold &&
        Math.abs(a[i + 2] - b[i + 2]) <= threshold &&
        Math.abs(a[i + 3] - b[i + 3]) <= threshold;
      if (same) continue;
      mask[p] = 1;
      different++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      maxY = y;
    }
  }
  const box = different ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } : null;
  return { mask, different, total, box };
}

/** Percentuale a due decimali che non arrotonda mai a 0 o a 100 ciò che non lo è. */
export function percent(different: number, total: number): number {
  if (total <= 0 || different <= 0) return 0;
  if (different >= total) return 100;
  return Math.min(99.99, Math.max(0.01, Math.round((different / total) * 10_000) / 100));
}

/** Maschera ridotta per l'anteprima: basta un pixel diverso perché il blocco risulti diverso. */
export function shrinkMask(mask: Uint8Array, from: Size, to: Size): Uint8Array {
  const out = new Uint8Array(to.width * to.height);
  for (let y = 0; y < from.height; y++) {
    const ty = Math.floor((y * to.height) / from.height);
    for (let x = 0; x < from.width; x++) {
      if (mask[y * from.width + x]) out[ty * to.width + Math.floor((x * to.width) / from.width)] = 1;
    }
  }
  return out;
}

/** Colore delle differenze (magenta). */
export const HIGHLIGHT: readonly [number, number, number] = [255, 0, 200];

/** Riscrive `base` (copia di A): differenze in magenta, il resto in grigio chiaro per orientarsi. */
export function paintDiff(base: Uint8ClampedArray, mask: Uint8Array): void {
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4;
    if (mask[p]) {
      base[i] = HIGHLIGHT[0];
      base[i + 1] = HIGHLIGHT[1];
      base[i + 2] = HIGHLIGHT[2];
    } else {
      const gray = 0.299 * base[i] + 0.587 * base[i + 1] + 0.114 * base[i + 2];
      // 30% del grigio sul bianco, tenendo conto della trasparenza
      const v = 255 - (255 - gray) * 0.3 * (base[i + 3] / 255);
      base[i] = base[i + 1] = base[i + 2] = v;
    }
    base[i + 3] = 255;
  }
}
