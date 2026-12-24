// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Un pollice in millimetri (valore esatto per definizione). */
export const MM_PER_INCH = 25.4;
export const MAX_PIXELS = 1_000_000;
export const MAX_DPI = 10_000;
export const MAX_SIZE_MM = 100_000;
export const MAX_FILE_BYTES = 60 * 1024 * 1024;

export type Unit = 'cm' | 'mm' | 'in';
export const UNIT_MM: Readonly<Record<Unit, number>> = { cm: 10, mm: 1, in: MM_PER_INCH };

export const pxToMm = (px: number, dpi: number): number => (px / dpi) * MM_PER_INCH;
export const mmToPx = (mm: number, dpi: number): number => Math.round((mm * dpi) / MM_PER_INCH);

export const validPixels = (n: number | null): n is number => n !== null && Number.isInteger(n) && n >= 1 && n <= MAX_PIXELS;
export const validDpi = (n: number | null): n is number => n !== null && n >= 1 && n <= MAX_DPI;
export const validSizeMm = (n: number | null): n is number => n !== null && n > 0 && n <= MAX_SIZE_MM;

export type Quality = 'excellent' | 'good' | 'fair' | 'low';

/** Giudizio sulla risoluzione effettiva di una stampa guardata da vicino. */
export function quality(dpi: number): Quality {
  // tolleranza di mezzo punto: 1181 px su 10 cm sono 299,97 dpi, cioè 300
  if (dpi >= 299.5) return 'excellent';
  if (dpi >= 199.5) return 'good';
  if (dpi >= 149.5) return 'fair';
  return 'low';
}

/**
 * Distanza (cm) oltre la quale l'occhio con acuità 10/10, che separa circa un primo d'arco,
 * non distingue più due punti adiacenti a quella risoluzione.
 */
export function acuityDistanceCm(dpi: number): number {
  return MM_PER_INCH / dpi / Math.tan(Math.PI / (180 * 60)) / 10;
}

export const diagonalMm = (w: number, h: number): number => Math.hypot(w, h);

/** Distanza di visione consigliata per vedere tutta la stampa: circa 1,5 volte la diagonale. */
export const comfortDistanceCm = (wMm: number, hMm: number): number => (1.5 * diagonalMm(wMm, hMm)) / 10;

export interface Fit {
  /** Risoluzione quando l'immagine riempie tutto il foglio. */
  dpi: number;
  /** Parte dell'immagine tagliata per riempire il foglio, da 0 a 1. */
  crop: number;
}

/** Riempie un formato con l'immagine (ruotando il formato come l'immagine) e dice cosa si perde. */
export function fitFormat(pxW: number, pxH: number, mmA: number, mmB: number): Fit {
  const pxLong = Math.max(pxW, pxH);
  const pxShort = Math.min(pxW, pxH);
  const mmLong = Math.max(mmA, mmB);
  const mmShort = Math.min(mmA, mmB);
  const dpi = Math.min(pxLong / mmLong, pxShort / mmShort) * MM_PER_INCH;
  const image = pxLong / pxShort;
  const paper = mmLong / mmShort;
  return { dpi, crop: 1 - Math.min(image, paper) / Math.max(image, paper) };
}

export interface PrintFormat {
  id: string;
  w: number;
  h: number;
}

/** Formati di stampa comuni, in millimetri (lato corto × lato lungo). */
export const PRINT_FORMATS: readonly PrintFormat[] = [
  { id: '10×15 cm', w: 100, h: 150 },
  { id: '13×18 cm', w: 130, h: 180 },
  { id: '20×30 cm', w: 200, h: 300 },
  { id: 'A4', w: 210, h: 297 },
  { id: 'A3', w: 297, h: 420 },
  { id: '50×70 cm', w: 500, h: 700 },
  { id: '70×100 cm', w: 700, h: 1000 },
];

export const REFERENCE_DPI: readonly number[] = [300, 240, 200, 150, 100, 72];

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Proporzioni intere ridotte, solo se restano leggibili (es. 3:2, 16:9); altrimenti null. */
export function simpleRatio(w: number, h: number): string | null {
  const g = gcd(w, h);
  const a = w / g;
  const b = h / g;
  return a <= 32 && b <= 32 ? `${a}:${b}` : null;
}
