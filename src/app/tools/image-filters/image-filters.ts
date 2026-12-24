// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Filtri sui pixel RGBA (senza ctx.filter, che Safari non ha). Le matrici di colore sono quelle di
// W3C Filter Effects 1 (saturate, grayscale, sepia); luminosità e contrasto seguono le stesse funzioni.

export type FilterKey = 'brightness' | 'contrast' | 'saturation' | 'grayscale' | 'sepia' | 'sharpen' | 'blur' | 'vignette';
export type FilterSettings = Record<FilterKey, number>;

export const FILTER_KEYS: readonly FilterKey[] = ['brightness', 'contrast', 'saturation', 'grayscale', 'sepia', 'sharpen', 'blur', 'vignette'];
export const LIMITS: Record<FilterKey, { min: number; max: number }> = {
  brightness: { min: -100, max: 100 },
  contrast: { min: -100, max: 100 },
  saturation: { min: -100, max: 100 },
  grayscale: { min: 0, max: 100 },
  sepia: { min: 0, max: 100 },
  sharpen: { min: 0, max: 100 },
  blur: { min: 0, max: 100 },
  vignette: { min: 0, max: 100 },
};
export const DEFAULT_SETTINGS: FilterSettings = { brightness: 0, contrast: 0, saturation: 0, grayscale: 0, sepia: 0, sharpen: 0, blur: 0, vignette: 0 };

/** Oltre questa dimensione un'immagine non si elabora (memoria del browser). */
export const MAX_PIXELS = 40_000_000;

/** Valore intero dentro i limiti del cursore; `fallback` se non è un numero. */
export function clampSetting(key: FilterKey, value: unknown, fallback = DEFAULT_SETTINGS[key]): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, Math.round(n)));
}

export const isNeutral = (s: FilterSettings): boolean => FILTER_KEYS.every((k) => s[k] === 0);

/** Matrice 3×3 per righe. */
export type Matrix = readonly [number, number, number, number, number, number, number, number, number];

export function saturateMatrix(s: number): Matrix {
  return [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
}
/** `amount` da 0 (nessun effetto) a 1. */
export function grayscaleMatrix(amount: number): Matrix {
  const k = 1 - amount;
  return [0.2126 + 0.7874 * k, 0.7152 - 0.7152 * k, 0.0722 - 0.0722 * k, 0.2126 - 0.2126 * k, 0.7152 + 0.2848 * k, 0.0722 - 0.0722 * k, 0.2126 - 0.2126 * k, 0.7152 - 0.7152 * k, 0.0722 + 0.9278 * k];
}
export function sepiaMatrix(amount: number): Matrix {
  const k = 1 - amount;
  return [0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k, 0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k, 0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k];
}

function applyMatrix(d: Uint8ClampedArray, m: Matrix): void {
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    d[i] = m[0] * r + m[1] * g + m[2] * b;
    d[i + 1] = m[3] * r + m[4] * g + m[5] * b;
    d[i + 2] = m[6] * r + m[7] * g + m[8] * b;
  }
}

/** Luminosità (moltiplica) e poi contrasto (attorno al grigio medio), con una tabella. */
function applyLevels(d: Uint8ClampedArray, brightness: number, contrast: number): void {
  const b = 1 + brightness / 100;
  const c = 1 + contrast / 100;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = (Math.min(255, v * b) - 127.5) * c + 127.5;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[d[i]];
    d[i + 1] = lut[d[i + 1]];
    d[i + 2] = lut[d[i + 2]];
  }
}

/** Media mobile lungo una direzione, con i bordi ripetuti. `step` è la distanza fra due pixel della riga. */
function boxPass(src: Uint16Array, dst: Uint16Array, lines: number, length: number, lineStep: number, step: number, radius: number): void {
  const size = radius * 2 + 1;
  for (let l = 0; l < lines; l++) {
    const base = l * lineStep;
    for (let c = 0; c < 4; c++) {
      const at = (i: number): number => src[base + Math.min(length - 1, Math.max(0, i)) * step + c];
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < length; i++) {
        dst[base + i * step + c] = sum / size + 0.5;
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
  }
}

/**
 * Sfocatura a scatola ripetuta `passes` volte (tre passate approssimano una gaussiana), con alfa premoltiplicata
 * perché i pixel trasparenti non sporchino i bordi. Rende una nuova immagine.
 */
export function boxBlur(d: Uint8ClampedArray, w: number, h: number, radius: number, passes = 3): Uint8ClampedArray {
  if (radius < 1) return d.slice();
  // interi a 16 bit (colore × alfa arriva a 65025): metà della memoria dei float sulle immagini grandi
  const a = new Uint16Array(d.length);
  const b = new Uint16Array(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const alpha = d[i + 3];
    a[i] = d[i] * alpha;
    a[i + 1] = d[i + 1] * alpha;
    a[i + 2] = d[i + 2] * alpha;
    a[i + 3] = alpha * 255;
  }
  for (let p = 0; p < passes; p++) {
    boxPass(a, b, h, w, w * 4, 4, radius);
    boxPass(b, a, w, h, 4, w * 4, radius);
  }
  const out = new Uint8ClampedArray(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const k = a[i + 3] > 0 ? 255 / a[i + 3] : 0;
    out[i] = a[i] * k;
    out[i + 1] = a[i + 1] * k;
    out[i + 2] = a[i + 2] * k;
    out[i + 3] = a[i + 3] / 255;
  }
  return out;
}

/** Raggio della sfocatura in pixel: proporzionale al lato corto, così anteprima ed esportazione coincidono. */
export function blurRadius(value: number, w: number, h: number): number {
  return value <= 0 ? 0 : Math.max(1, Math.round((value / 100) * 0.03 * Math.min(w, h)));
}

/** Maschera di contrasto: aggiunge la differenza fra l'immagine e una sua versione sfocata. */
function sharpen(d: Uint8ClampedArray, w: number, h: number, value: number): void {
  const soft = boxBlur(d, w, h, Math.max(1, Math.round(Math.min(w, h) / 1000)), 1);
  const amount = (value / 100) * 1.5;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + amount * (d[i + c] - soft[i + c]);
  }
}

/** Fattore di luminosità della vignettatura a distanza `dist` dal centro (0 centro, 1 angolo). */
export function vignetteFactor(dist: number, value: number): number {
  const t = Math.min(1, Math.max(0, (dist - 0.3) / 0.7));
  return 1 - (value / 100) * t * t * (3 - 2 * t);
}

function vignette(d: Uint8ClampedArray, w: number, h: number, value: number): void {
  const cx = w / 2;
  const cy = h / 2;
  const max = Math.hypot(cx, cy);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const f = vignetteFactor(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / max, value);
      d[i] *= f;
      d[i + 1] *= f;
      d[i + 2] *= f;
    }
  }
}

/** Applica tutti i filtri sul posto, nell'ordine: sfocatura, nitidezza, luce, colore, vignettatura. */
export function applyFilters(d: Uint8ClampedArray, w: number, h: number, s: FilterSettings): void {
  if (d.length !== w * h * 4) throw new RangeError('size');
  if (s.blur > 0) d.set(boxBlur(d, w, h, blurRadius(s.blur, w, h)));
  if (s.sharpen > 0) sharpen(d, w, h, s.sharpen);
  if (s.brightness !== 0 || s.contrast !== 0) applyLevels(d, s.brightness, s.contrast);
  if (s.saturation !== 0) applyMatrix(d, saturateMatrix(1 + s.saturation / 100));
  if (s.grayscale > 0) applyMatrix(d, grayscaleMatrix(s.grayscale / 100));
  if (s.sepia > 0) applyMatrix(d, sepiaMatrix(s.sepia / 100));
  if (s.vignette > 0) vignette(d, w, h, s.vignette);
}

/** Compone sul bianco (il JPEG non ha trasparenza). */
export function flattenWhite(d: Uint8ClampedArray): void {
  for (let i = 0; i < d.length; i += 4) {
    const k = d[i + 3] / 255;
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * k + 255 * (1 - k);
    d[i + 3] = 255;
  }
}
