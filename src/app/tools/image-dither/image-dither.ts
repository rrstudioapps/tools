// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Dithering di un'immagine su una tavolozza ridotta (logica pura, sui byte RGBA). */

export const ALGORITHMS = ['floyd', 'atkinson', 'bayer2', 'bayer4', 'bayer8', 'none'] as const;
export type Algorithm = (typeof ALGORITHMS)[number];
export const PALETTES = ['bw', 'gameboy', 'web', 'image'] as const;
export type PaletteId = (typeof PALETTES)[number];
export type Rgb = readonly [number, number, number];

export const LIMITS = {
  pixel: { min: 1, max: 16 },
  colors: { min: 2, max: 32 },
} as const;
export type NumberKey = keyof typeof LIMITS;

/** Pixel massimi elaborati (dopo la riduzione): oltre, l'immagine viene ridotta ancora. */
export const MAX_WORK_PIXELS = 2_000_000;
/** Pixel massimi dell'immagine di partenza. */
export const MAX_SOURCE_PIXELS = 40_000_000;

export interface DitherSettings {
  algorithm: Algorithm;
  palette: PaletteId;
  /** Lato del «pixel» in pixel dell'immagine di partenza. */
  pixel: number;
  /** Numero di colori, solo per la tavolozza presa dall'immagine. */
  colors: number;
  /** Il file scaricato torna alle misure di partenza, con i pixel ingranditi. */
  upscale: boolean;
}
export const DEFAULT_SETTINGS: DitherSettings = { algorithm: 'floyd', palette: 'bw', pixel: 2, colors: 8, upscale: true };

/** I quattro verdi del primo Game Boy, dal più scuro al più chiaro. */
export const GAMEBOY: readonly Rgb[] = [
  [15, 56, 15],
  [48, 98, 48],
  [139, 172, 15],
  [155, 188, 15],
];
const BW: readonly Rgb[] = [
  [0, 0, 0],
  [255, 255, 255],
];
/** I 216 colori «web safe»: ogni canale è un multiplo di 0x33. */
export const WEB_SAFE: readonly Rgb[] = Array.from({ length: 216 }, (_, i): Rgb => [Math.floor(i / 36) * 51, (Math.floor(i / 6) % 6) * 51, (i % 6) * 51]);

export function clampNumber(key: NumberKey, value: string, fallback: number): number {
  const n = value.trim() === '' ? NaN : Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, n));
}

/** Misure dell'immagine ridotta su cui si fa il dithering. */
export function workSize(width: number, height: number, pixel: number): { width: number; height: number } {
  let w = Math.max(1, Math.round(width / pixel));
  let h = Math.max(1, Math.round(height / pixel));
  if (w * h > MAX_WORK_PIXELS) {
    const k = Math.sqrt(MAX_WORK_PIXELS / (w * h));
    w = Math.max(1, Math.floor(w * k));
    h = Math.max(1, Math.floor(h * k));
  }
  return { width: w, height: h };
}

/** Matrice di Bayer di lato n (potenza di 2), valori da 0 a n² - 1. */
export function bayerMatrix(n: number): number[][] {
  if (n <= 1) return [[0]];
  const half = bayerMatrix(n / 2);
  const m = half.length;
  return Array.from({ length: n }, (_, y) =>
    Array.from({ length: n }, (_, x) => 4 * half[y % m][x % m] + [0, 2, 3, 1][(y < m ? 0 : 2) + (x < m ? 0 : 1)]),
  );
}

/** Tavolozza presa dall'immagine col taglio mediano; i pixel quasi trasparenti non contano. */
export function medianCut(data: Uint8ClampedArray, count: number): Rgb[] {
  const pixels: Rgb[] = [];
  // al massimo circa 65 mila campioni: bastano e tengono la risposta immediata
  const step = Math.max(1, Math.floor(data.length / 4 / 65536));
  for (let i = 0; i < data.length; i += 4 * step) if (data[i + 3] >= 128) pixels.push([data[i], data[i + 1], data[i + 2]]);
  if (pixels.length === 0) return [...BW];

  const widest = (box: Rgb[]): { channel: 0 | 1 | 2; range: number } => {
    let best: { channel: 0 | 1 | 2; range: number } = { channel: 0, range: 0 };
    for (const c of [0, 1, 2] as const) {
      let lo = 255;
      let hi = 0;
      for (const p of box) {
        lo = Math.min(lo, p[c]);
        hi = Math.max(hi, p[c]);
      }
      if (hi - lo > best.range) best = { channel: c, range: hi - lo };
    }
    return best;
  };

  const boxes = [{ pixels, ...widest(pixels) }];
  while (boxes.length < count) {
    // si divide il blocco con più differenza di colore, pesata sul numero di pixel
    let pick = -1;
    let score = 0;
    boxes.forEach((b, i) => {
      const s = b.range * b.pixels.length;
      if (s > score) [pick, score] = [i, s];
    });
    if (pick < 0) break;
    const { pixels: list, channel } = boxes[pick];
    list.sort((a, b) => a[channel] - b[channel]);
    // il taglio cade fra due valori diversi, il più vicino alla mediana
    const mid = list.length >> 1;
    let up = mid;
    while (up < list.length && list[up][channel] === list[up - 1]?.[channel]) up++;
    let down = mid;
    while (down > 0 && list[down][channel] === list[down - 1][channel]) down--;
    const cut = down > 0 && (up >= list.length || mid - down <= up - mid) ? down : up;
    const a = list.slice(0, cut);
    const b = list.slice(cut);
    boxes.splice(pick, 1, { pixels: a, ...widest(a) }, { pixels: b, ...widest(b) });
  }
  return boxes.map((b): Rgb => {
    const sum = [0, 0, 0];
    for (const p of b.pixels) for (let c = 0; c < 3; c++) sum[c] += p[c];
    return [Math.round(sum[0] / b.pixels.length), Math.round(sum[1] / b.pixels.length), Math.round(sum[2] / b.pixels.length)];
  });
}

export function paletteFor(id: PaletteId, data: Uint8ClampedArray, colors: number): readonly Rgb[] {
  if (id === 'bw') return BW;
  if (id === 'gameboy') return GAMEBOY;
  if (id === 'web') return WEB_SAFE;
  return medianCut(data, colors);
}

export function toHex(c: Rgb): string {
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Spostamenti [dx, dy, peso] con cui si distribuisce l'errore ai pixel vicini. */
const DIFFUSION: Record<'floyd' | 'atkinson', readonly (readonly [number, number, number])[]> = {
  floyd: [
    [1, 0, 7 / 16],
    [-1, 1, 3 / 16],
    [0, 1, 5 / 16],
    [1, 1, 1 / 16],
  ],
  // Atkinson distribuisce solo 6/8 dell'errore: più contrasto
  atkinson: [
    [1, 0, 1 / 8],
    [2, 0, 1 / 8],
    [-1, 1, 1 / 8],
    [0, 1, 1 / 8],
    [1, 1, 1 / 8],
    [0, 2, 1 / 8],
  ],
};

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/**
 * Applica il dithering e restituisce un nuovo buffer RGBA. Con bianco e nero e Game Boy si lavora sulla
 * luminosità (i toni vanno dal più scuro al più chiaro della tavolozza), negli altri casi sul colore.
 * I pixel con opacità sotto la metà restano trasparenti.
 */
export function dither(data: Uint8ClampedArray, width: number, height: number, algorithm: Algorithm, id: PaletteId, palette: readonly Rgb[]): Uint8ClampedArray {
  const gray = id === 'bw' || id === 'gameboy';
  const levels = palette.length;
  const work = new Float32Array(width * height * 3);
  for (let p = 0; p < width * height; p++) {
    const r = data[p * 4];
    const g = data[p * 4 + 1];
    const b = data[p * 4 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    work[p * 3] = gray ? y : r;
    work[p * 3 + 1] = gray ? y : g;
    work[p * 3 + 2] = gray ? y : b;
  }

  /** Indice nella tavolozza del colore più vicino. */
  const nearest = (r: number, g: number, b: number): number => {
    if (gray) return Math.round((r / 255) * (levels - 1));
    // nel cubo regolare il più vicino si trova canale per canale
    if (id === 'web') return Math.round(r / 51) * 36 + Math.round(g / 51) * 6 + Math.round(b / 51);
    let index = 0;
    let best = Infinity;
    for (let i = 0; i < levels; i++) {
      const c = palette[i];
      const dr = c[0] - r;
      const dg = c[1] - g;
      const db = c[2] - b;
      const d = dr * dr + dg * dg + db * db;
      if (d < best) {
        best = d;
        index = i;
      }
    }
    return index;
  };

  const bayer = algorithm.startsWith('bayer') ? bayerMatrix(Number(algorithm.slice(5))) : null;
  // ampiezza del disturbo ordinato: circa la distanza fra due toni vicini della tavolozza
  const spread = gray ? 255 / (levels - 1) : id === 'web' ? 51 : 255 / Math.cbrt(levels);
  const kernel = algorithm === 'floyd' || algorithm === 'atkinson' ? DIFFUSION[algorithm] : null;
  const out = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (data[p * 4 + 3] < 128) continue;
      let offset = 0;
      if (bayer) {
        const n = bayer.length;
        offset = ((bayer[y % n][x % n] + 0.5) / (n * n) - 0.5) * spread;
      }
      const r = clamp255(work[p * 3] + offset);
      const g = clamp255(work[p * 3 + 1] + offset);
      const b = clamp255(work[p * 3 + 2] + offset);
      const index = nearest(r, g, b);
      const color = palette[index];
      out[p * 4] = color[0];
      out[p * 4 + 1] = color[1];
      out[p * 4 + 2] = color[2];
      out[p * 4 + 3] = 255;
      if (!kernel) continue;
      // in scala di grigi l'errore si misura sul tono, non sul colore che lo rappresenta
      const tone = gray ? (index * 255) / (levels - 1) : 0;
      const er = r - (gray ? tone : color[0]);
      const eg = g - (gray ? tone : color[1]);
      const eb = b - (gray ? tone : color[2]);
      for (let k = 0; k < kernel.length; k++) {
        const nx = x + kernel[k][0];
        const ny = y + kernel[k][1];
        if (nx < 0 || nx >= width || ny >= height) continue;
        const weight = kernel[k][2];
        const q = (ny * width + nx) * 3;
        work[q] += er * weight;
        work[q + 1] += eg * weight;
        work[q + 2] += eb * weight;
      }
    }
  }
  return out;
}

/** «foto.jpg» → «foto-dithering.png». */
export function outputName(name: string, suffix: string): string {
  const base = name.replace(/\.[^.]*$/, '').trim() || 'image';
  return `${base}-${suffix}.png`;
}
