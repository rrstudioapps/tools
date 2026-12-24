// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Da un'immagine allo schema a punto croce: media dei pixel per punto, riduzione dei colori con k-means nello spazio
 * CIE Lab (D65), simboli e misure. Tutto deterministico: la stessa immagine dà lo stesso schema.
 */

export const LIMITS = { side: [10, 300], colors: [2, 40], count: [6, 40], pixels: 40_000_000 } as const;
/** Pixel per lato mediati in ogni punto. */
export const SAMPLES = 4;

/** Simboli scelti per non confondersi fra loro, nemmeno capovolti; uno per colore. */
export const SYMBOLS = [
  '●', '×', '▲', '○', '■', '+', '◇', '#', 'A', '△', '◆', '=', 'K', '□', '/', '4',
  '▼', 'T', '*', '2', 'H', '%', '\\', '3', 'E', '@', 'M', '5', 'N', '<', 'R', '7',
  'F', '?', 'U', '8', 'W', 'Y', 'C', 'L',
] as const;

export type Rgb = [number, number, number];
export type Lab = [number, number, number];

const lin = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const gam = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));
const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const fInv = (t: number): number => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
const WHITE = [0.95047, 1, 1.08883];

export function rgbToLab([r, g, b]: Rgb): Lab {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = f((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / WHITE[0]);
  const y = f((0.2126729 * R + 0.7151522 * G + 0.072175 * B) / WHITE[1]);
  const z = f((0.0193339 * R + 0.119192 * G + 0.9503041 * B) / WHITE[2]);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function labToRgb([L, a, b]: Lab): Rgb {
  const fy = (L + 16) / 116;
  const x = WHITE[0] * fInv(fy + a / 500);
  const y = WHITE[1] * fInv(fy);
  const z = WHITE[2] * fInv(fy - b / 200);
  return [
    gam(3.2404542 * x - 1.5371385 * y - 0.4985314 * z),
    gam(-0.969266 * x + 1.8760108 * y + 0.041556 * z),
    gam(0.0556434 * x - 0.2040259 * y + 1.0572252 * z),
  ];
}

export const toHex = (c: Rgb): string => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

/** Nero o bianco, quello che si legge meglio sul colore. */
export const inkFor = (c: Rgb): '#000000' | '#ffffff' => (0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]) > 0.18 ? '#000000' : '#ffffff');

/** Punti della griglia per un'immagine: la larghezza chiesta, ridotta se l'altezza supererebbe il massimo. */
export function gridSize(imageWidth: number, imageHeight: number, width: number): { width: number; height: number; reduced: boolean } {
  const max = LIMITS.side[1];
  const height = Math.max(1, Math.round((width * imageHeight) / imageWidth));
  if (height <= max) return { width, height, reduced: false };
  return { width: Math.max(1, Math.round((max * imageWidth) / imageHeight)), height: max, reduced: true };
}

/**
 * Media a blocchi di `samples`×`samples` pixel, pesata sulla trasparenza. Il risultato ha un pixel per punto;
 * un blocco per più di metà trasparente resta vuoto (alfa 0).
 */
export function boxDownscale(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, samples: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const row = width * samples * 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = 0; j < samples; j++) {
        for (let i = 0; i < samples; i++) {
          const p = (y * samples + j) * row + (x * samples + i) * 4;
          const alpha = rgba[p + 3];
          r += rgba[p] * alpha;
          g += rgba[p + 1] * alpha;
          b += rgba[p + 2] * alpha;
          a += alpha;
        }
      }
      if (a < 128 * samples * samples) continue;
      out.set([r / a, g / a, b / a, 255], (y * width + x) * 4);
    }
  }
  return out;
}

export interface Thread {
  rgb: Rgb;
  hex: string;
  symbol: string;
  stitches: number;
}

export interface Pattern {
  width: number;
  height: number;
  /** Indice del colore per ogni punto, riga per riga; -1 = vuoto. */
  cells: Int16Array;
  threads: Thread[];
}

const dist = (a: Lab, b: Lab): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

function nearest(p: Lab, centers: readonly Lab[]): number {
  let best = 0;
  let d = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const v = dist(p, centers[i]);
    if (v < d) {
      d = v;
      best = i;
    }
  }
  return best;
}

/** k-means con pesi; i centri iniziali sono scelti allontanandosi ogni volta dai precedenti. */
function kmeans(points: readonly Lab[], weights: readonly number[], k: number): Lab[] {
  let first = 0;
  for (let i = 1; i < points.length; i++) if (weights[i] > weights[first]) first = i;
  const centers: Lab[] = [points[first]];
  const far = points.map((p) => dist(p, points[first]));
  while (centers.length < Math.min(k, points.length)) {
    let pick = -1;
    let score = 0;
    for (let i = 0; i < points.length; i++) {
      const s = far[i] * Math.sqrt(weights[i]);
      if (s > score) {
        score = s;
        pick = i;
      }
    }
    if (pick < 0) break;
    centers.push(points[pick]);
    for (let i = 0; i < points.length; i++) far[i] = Math.min(far[i], dist(points[i], points[pick]));
  }
  for (let turn = 0; turn < 12; turn++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < points.length; i++) {
      const s = sums[nearest(points[i], centers)];
      const w = weights[i];
      s[0] += points[i][0] * w;
      s[1] += points[i][1] * w;
      s[2] += points[i][2] * w;
      s[3] += w;
    }
    let moved = 0;
    sums.forEach((s, i) => {
      if (!s[3]) return;
      const next: Lab = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
      moved = Math.max(moved, dist(next, centers[i]));
      centers[i] = next;
    });
    if (moved < 0.01) break;
  }
  return centers;
}

/** `pixels`: un pixel RGBA per punto (alfa 0 = vuoto). */
export function makePattern(pixels: Uint8ClampedArray | Uint8Array, width: number, height: number, colors: number): Pattern {
  const size = width * height;
  // colori simili raccolti (5 bit per canale): pochi punti per il k-means anche con una foto grande
  const buckets = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < size; i++) {
    const p = i * 4;
    if (!pixels[p + 3]) continue;
    const key = ((pixels[p] >> 3) << 10) | ((pixels[p + 1] >> 3) << 5) | (pixels[p + 2] >> 3);
    const b = buckets.get(key);
    if (b) {
      b[0] += pixels[p];
      b[1] += pixels[p + 1];
      b[2] += pixels[p + 2];
      b[3]++;
    } else buckets.set(key, [pixels[p], pixels[p + 1], pixels[p + 2], 1]);
  }
  const cells = new Int16Array(size).fill(-1);
  if (buckets.size === 0) return { width, height, cells, threads: [] };
  const list = [...buckets.values()];
  const points = list.map((b) => rgbToLab([Math.round(b[0] / b[3]), Math.round(b[1] / b[3]), Math.round(b[2] / b[3])]));
  const k = Math.min(Math.max(colors, 1), SYMBOLS.length);
  const palette = [...new Map(kmeans(points, list.map((b) => b[3]), k).map((c) => [toHex(labToRgb(c)), labToRgb(c)])).values()];
  const labs = palette.map(rgbToLab);
  const counts = palette.map(() => 0);
  const cache = new Map<number, number>();
  for (let i = 0; i < size; i++) {
    const p = i * 4;
    if (!pixels[p + 3]) continue;
    const key = (pixels[p] << 16) | (pixels[p + 1] << 8) | pixels[p + 2];
    let c = cache.get(key);
    if (c === undefined) {
      c = nearest(rgbToLab([pixels[p], pixels[p + 1], pixels[p + 2]]), labs);
      cache.set(key, c);
    }
    cells[i] = c;
    counts[c]++;
  }
  const order = palette.map((_, i) => i).filter((i) => counts[i] > 0).sort((a, b) => counts[b] - counts[a] || a - b);
  const remap = new Map(order.map((old, now) => [old, now]));
  for (let i = 0; i < size; i++) if (cells[i] >= 0) cells[i] = remap.get(cells[i])!;
  const threads = order.map((old, i) => ({ rgb: palette[old], hex: toHex(palette[old]), symbol: SYMBOLS[i], stitches: counts[old] }));
  return { width, height, cells, threads };
}

/** Lato finito in centimetri, dato il numero di punti e i punti per pollice della tela. */
export const sizeCm = (stitches: number, perInch: number): number => (stitches / perInch) * 2.54;

export interface Page {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Riquadri di stampa, da sinistra a destra e dall'alto in basso. */
export function splitPages(width: number, height: number, across = 50, down = 70): Page[] {
  const out: Page[] = [];
  for (let y = 0; y < height; y += down) {
    for (let x = 0; x < width; x += across) out.push({ x, y, width: Math.min(across, width - x), height: Math.min(down, height - y) });
  }
  return out;
}
