// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Fototessere e foto ripetute su un foglio: misure in millimetri, conversione in pixel a 300 dpi, ritaglio e densità JPEG.

export const DPI = 300;
export const MM_PER_INCH = 25.4;

export const SHEETS = {
  '10x15': { w: 100, h: 150 },
  '13x18': { w: 130, h: 180 },
  a4: { w: 210, h: 297 },
} as const;
export type SheetId = keyof typeof SHEETS;
export const SHEET_IDS = Object.keys(SHEETS) as SheetId[];

export const PRESETS = {
  '35x45': { w: 35, h: 45 },
  '50x50': { w: 50, h: 50 },
} as const;
export type PhotoPreset = keyof typeof PRESETS | 'custom';
export const PHOTO_PRESETS: readonly PhotoPreset[] = ['35x45', '50x50', 'custom'];

export const GUIDES = ['marks', 'border', 'none'] as const;
export type Guides = (typeof GUIDES)[number];

export const MIN_SIDE_MM = 10;
export const MAX_SIDE_MM = 300;
export const MAX_SPACE_MM = 20;
export const MAX_ZOOM = 4;
export const MAX_FILE_BYTES = 40 * 1024 * 1024;
export const MAX_PIXELS = 60_000_000;
/** Sotto questa risoluzione effettiva la stampa risulta sgranata. */
export const LOW_DPI = 200;

export function mmToPx(mm: number, dpi = DPI): number {
  return Math.round((mm / MM_PER_INCH) * dpi);
}

export function mmToPt(mm: number): number {
  return (mm / MM_PER_INCH) * 72;
}

export interface LayoutInput {
  sheet: SheetId;
  photoW: number;
  photoH: number;
  margin: number;
  gap: number;
  /** Numero di foto richiesto; null = tutte quelle che entrano. */
  count: number | null;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  /** Misure del foglio in mm, già nell'orientamento scelto. */
  sheetW: number;
  sheetH: number;
  landscape: boolean;
  cols: number;
  rows: number;
  /** Quante foto entrano al massimo. */
  capacity: number;
  /** Posizione di ogni foto in mm dall'angolo in alto a sinistra. */
  cells: Rect[];
}

export type LayoutError = 'size' | 'space' | 'noFit' | 'count';
export type LayoutResult = { ok: true; layout: Layout } | { ok: false; error: LayoutError };

const fitCount = (space: number, side: number, gap: number): number => Math.max(0, Math.floor((space + gap) / (side + gap) + 1e-9));

/** Prova il foglio in verticale e in orizzontale e tiene l'orientamento che contiene più foto (a parità, verticale). */
export function computeLayout(i: LayoutInput): LayoutResult {
  const inRange = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;
  if (!inRange(i.photoW, MIN_SIDE_MM, MAX_SIDE_MM) || !inRange(i.photoH, MIN_SIDE_MM, MAX_SIDE_MM)) return { ok: false, error: 'size' };
  if (!inRange(i.margin, 0, MAX_SPACE_MM) || !inRange(i.gap, 0, MAX_SPACE_MM)) return { ok: false, error: 'space' };
  const base = SHEETS[i.sheet];
  const tries = [false, true].map((landscape) => {
    const sheetW = landscape ? base.h : base.w;
    const sheetH = landscape ? base.w : base.h;
    const cols = fitCount(sheetW - 2 * i.margin, i.photoW, i.gap);
    const rows = fitCount(sheetH - 2 * i.margin, i.photoH, i.gap);
    return { sheetW, sheetH, landscape, cols, rows };
  });
  const best = tries[1].cols * tries[1].rows > tries[0].cols * tries[0].rows ? tries[1] : tries[0];
  const capacity = best.cols * best.rows;
  if (capacity === 0) return { ok: false, error: 'noFit' };
  if (i.count !== null && (!Number.isInteger(i.count) || i.count < 1 || i.count > capacity)) return { ok: false, error: 'count' };
  const n = i.count ?? capacity;
  // il blocco delle foto è centrato sul foglio
  const left = (best.sheetW - (best.cols * i.photoW + (best.cols - 1) * i.gap)) / 2;
  const top = (best.sheetH - (best.rows * i.photoH + (best.rows - 1) * i.gap)) / 2;
  const cells: Rect[] = [];
  for (let k = 0; k < n; k++) {
    cells.push({
      x: left + (k % best.cols) * (i.photoW + i.gap),
      y: top + Math.floor(k / best.cols) * (i.photoH + i.gap),
      w: i.photoW,
      h: i.photoH,
    });
  }
  return { ok: true, layout: { ...best, capacity, cells } };
}

/**
 * Posizioni (mm) delle linee di taglio: i bordi di tutte le foto. Le linee attraversano il foglio
 * e vengono disegnate sotto le foto, così restano visibili solo nei margini e negli spazi.
 */
export function cutLines(cells: readonly Rect[]): { xs: number[]; ys: number[] } {
  const unique = (values: number[]) => [...new Set(values.map((v) => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
  return {
    xs: unique(cells.flatMap((c) => [c.x, c.x + c.w])),
    ys: unique(cells.flatMap((c) => [c.y, c.y + c.h])),
  };
}

/**
 * Ritaglio della foto originale con le proporzioni richieste: il più grande possibile, ridotto dallo zoom,
 * spostato secondo posX/posY (0 = sinistra/alto, 50 = centro, 100 = destra/basso).
 */
export function cropRect(srcW: number, srcH: number, aspect: number, zoom: number, posX: number, posY: number): Rect {
  const clamp = (v: number, min: number, max: number) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min);
  let w = srcW;
  let h = srcW / aspect;
  if (h > srcH) {
    h = srcH;
    w = srcH * aspect;
  }
  const z = clamp(zoom, 1, MAX_ZOOM);
  w /= z;
  h /= z;
  return { x: ((srcW - w) * clamp(posX, 0, 100)) / 100, y: ((srcH - h) * clamp(posY, 0, 100)) / 100, w, h };
}

/** Risoluzione effettiva del ritaglio una volta stampato alla larghezza indicata. */
export function effectiveDpi(cropWidthPx: number, photoWidthMm: number): number {
  return Math.round(cropWidthPx / (photoWidthMm / MM_PER_INCH));
}

/**
 * Scrive la densità (punti per pollice) nel segmento JFIF APP0 di un JPEG, aggiungendolo se manca.
 * Struttura (JFIF 1.02): FFD8, FFE0, lunghezza 16, "JFIF\0", versione, unità (1 = dpi), X, Y, miniatura 0×0.
 */
export function setJpegDpi(jpeg: Uint8Array, dpi = DPI): Uint8Array {
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('jpeg');
  const hi = (dpi >> 8) & 0xff;
  const lo = dpi & 0xff;
  const hasJfif =
    jpeg.length >= 18 && jpeg[2] === 0xff && jpeg[3] === 0xe0 && [0x4a, 0x46, 0x49, 0x46, 0x00].every((b, k) => jpeg[6 + k] === b);
  if (hasJfif) {
    const out = jpeg.slice();
    out.set([1, hi, lo, hi, lo], 13);
    return out;
  }
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x02, 1, hi, lo, hi, lo, 0, 0];
  const out = new Uint8Array(jpeg.length + app0.length);
  out.set(jpeg.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(jpeg.subarray(2), 2 + app0.length);
  return out;
}

/** Nome del file scaricato, nella lingua dell'interfaccia. */
export function sheetFileName(lang: 'it' | 'en', sheet: SheetId, ext: 'jpg' | 'pdf'): string {
  return `${lang === 'it' ? 'foglio-foto' : 'photo-sheet'}-${sheet}.${ext}`;
}
