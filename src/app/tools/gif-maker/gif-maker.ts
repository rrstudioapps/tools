// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** GIF animata scritta in casa: quantizzazione (median cut), dithering di Floyd-Steinberg, LZW e formato GIF89a. */

export type FitMode = 'contain' | 'fill';

export interface GifSettings {
  /** Durata di ogni fotogramma senza durata propria, in millisecondi. */
  delayMs: number;
  /** Quante volte si vede l'animazione; 0 = per sempre. */
  plays: number;
  width: number;
  height: number;
  fit: FitMode;
  background: string;
  dither: boolean;
  colors: number;
}

export const LIMITS = {
  delayMs: { min: 20, max: 60_000 },
  plays: { min: 0, max: 1000 },
  side: { min: 16, max: 1280 },
  colors: { min: 2, max: 256 },
} as const;
export const MAX_FRAMES = 100;
/** Pixel totali (larghezza × altezza × fotogrammi) oltre i quali il browser rischia di bloccarsi. */
export const MAX_TOTAL_PIXELS = 60_000_000;
/** Lato lungo proposto dalla prima immagine. */
export const DEFAULT_SIDE = 480;

export const DEFAULTS: GifSettings = { delayMs: 500, plays: 0, width: 480, height: 360, fit: 'contain', background: '#ffffff', dither: true, colors: 256 };

export const isHexColor = (v: string): boolean => /^#[0-9a-f]{6}$/i.test(v);

export type SettingsError = 'delay' | 'plays' | 'size' | 'colors' | 'pixels';

const within = (v: number, r: { min: number; max: number }): boolean => Number.isInteger(v) && v >= r.min && v <= r.max;

/** Primo problema delle impostazioni (le durate proprie dei fotogrammi comprese), o null. */
export function checkSettings(s: GifSettings, ownDelays: readonly (number | null)[]): SettingsError | null {
  if (!within(s.delayMs, LIMITS.delayMs) || ownDelays.some((d) => d !== null && !within(d, LIMITS.delayMs))) return 'delay';
  if (!within(s.plays, LIMITS.plays)) return 'plays';
  if (!within(s.width, LIMITS.side) || !within(s.height, LIMITS.side)) return 'size';
  if (!within(s.colors, LIMITS.colors)) return 'colors';
  return s.width * s.height * ownDelays.length > MAX_TOTAL_PIXELS ? 'pixels' : null;
}

/** Misure proposte per la GIF: quelle dell'immagine, con il lato lungo al massimo `DEFAULT_SIDE`. */
export function suggestSize(width: number, height: number): { width: number; height: number } {
  const k = Math.min(1, DEFAULT_SIDE / Math.max(width, height));
  const fit = (v: number) => Math.min(LIMITS.side.max, Math.max(LIMITS.side.min, Math.round(v * k)));
  return { width: fit(width), height: fit(height) };
}

/** Millisecondi → centesimi di secondo, l'unità della GIF. Sotto i 2 i browser rallentano l'animazione. */
export const toCentiseconds = (ms: number): number => Math.min(65535, Math.max(2, Math.round(ms / 10)));

export interface Indexed {
  /** Terne RGB, al massimo 256 colori. */
  palette: Uint8Array;
  indices: Uint8Array;
}

interface Bin {
  c: [number, number, number];
  n: number;
}

/** Tavolozza esatta se i colori sono già pochi, altrimenti null. */
function exactColors(rgba: Uint8ClampedArray | Uint8Array, max: number): Map<number, number> | null {
  const map = new Map<number, number>();
  for (let i = 0; i < rgba.length; i += 4) {
    const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    if (!map.has(key)) {
      if (map.size === max) return null;
      map.set(key, map.size);
    }
  }
  return map;
}

/** Median cut su un istogramma a 6 bit per canale. */
export function medianCut(rgba: Uint8ClampedArray | Uint8Array, max: number): Uint8Array {
  const count = new Uint32Array(1 << 18);
  const sum = new Float64Array(3 << 18);
  for (let i = 0; i < rgba.length; i += 4) {
    const k = ((rgba[i] >> 2) << 12) | ((rgba[i + 1] >> 2) << 6) | (rgba[i + 2] >> 2);
    count[k]++;
    sum[k * 3] += rgba[i];
    sum[k * 3 + 1] += rgba[i + 1];
    sum[k * 3 + 2] += rgba[i + 2];
  }
  const all: Bin[] = [];
  for (let k = 0; k < count.length; k++) {
    const n = count[k];
    if (n) all.push({ c: [sum[k * 3] / n, sum[k * 3 + 1] / n, sum[k * 3 + 2] / n], n });
  }

  const measure = (bins: Bin[]) => {
    let channel = 0;
    let range = 0;
    let weight = 0;
    for (let c = 0; c < 3; c++) {
      let lo = 255;
      let hi = 0;
      for (const b of bins) {
        if (b.c[c] < lo) lo = b.c[c];
        if (b.c[c] > hi) hi = b.c[c];
      }
      if (hi - lo > range) {
        range = hi - lo;
        channel = c;
      }
    }
    for (const b of bins) weight += b.n;
    return { bins, channel, weight, score: bins.length > 1 ? range * weight : -1 };
  };

  const boxes = [measure(all)];
  while (boxes.length < max) {
    let best = 0;
    for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[best].score) best = i;
    const box = boxes[best];
    if (box.score < 0) break;
    const sorted = box.bins.sort((a, b) => a.c[box.channel] - b.c[box.channel]);
    // taglio alla mediana dei pixel, lasciando almeno un colore per parte
    let cut = 1;
    let seen = sorted[0].n;
    while (cut < sorted.length - 1 && seen < box.weight / 2) seen += sorted[cut++].n;
    boxes.splice(best, 1, measure(sorted.slice(0, cut)), measure(sorted.slice(cut)));
  }

  const palette = new Uint8Array(boxes.length * 3);
  boxes.forEach((box, i) => {
    for (let c = 0; c < 3; c++) palette[i * 3 + c] = Math.round(box.bins.reduce((t, b) => t + b.c[c] * b.n, 0) / box.weight);
  });
  return palette;
}

/** Riduce un fotogramma RGBA (opaco) a una tavolozza e agli indici, con dithering facoltativo. */
export function quantize(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, colors: number, dither: boolean): Indexed {
  const indices = new Uint8Array(width * height);
  const exact = exactColors(rgba, colors);
  if (exact) {
    const palette = new Uint8Array(exact.size * 3);
    for (const [key, i] of exact) palette.set([key >> 16, (key >> 8) & 255, key & 255], i * 3);
    for (let p = 0; p < indices.length; p++) indices[p] = exact.get((rgba[p * 4] << 16) | (rgba[p * 4 + 1] << 8) | rgba[p * 4 + 2])!;
    return { palette, indices };
  }

  const palette = medianCut(rgba, colors);
  const cache = new Int16Array(1 << 18).fill(-1);
  const nearest = (r: number, g: number, b: number): number => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    if (cache[key] >= 0) return cache[key];
    let best = 0;
    let dist = Infinity;
    for (let i = 0; i < palette.length; i += 3) {
      // il verde pesa di più: l'occhio lo distingue meglio
      const d = 2 * (palette[i] - r) ** 2 + 4 * (palette[i + 1] - g) ** 2 + 3 * (palette[i + 2] - b) ** 2;
      if (d < dist) {
        dist = d;
        best = i / 3;
      }
    }
    cache[key] = best;
    return best;
  };

  // errori di questa riga e della prossima, con una cella di bordo per lato
  let current = new Float32Array((width + 2) * 3);
  let next = new Float32Array((width + 2) * 3);
  const channel = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    // righe a serpentina: evita le scie in diagonale
    const dir = y % 2 ? -1 : 1;
    for (let step = 0; step < width; step++) {
      const x = dir > 0 ? step : width - 1 - step;
      const p = y * width + x;
      const at = (x + 1) * 3;
      for (let c = 0; c < 3; c++) {
        const v = rgba[p * 4 + c] + (dither ? current[at + c] : 0);
        channel[c] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
      }
      const i = nearest(channel[0], channel[1], channel[2]);
      indices[p] = i;
      if (!dither) continue;
      for (let c = 0; c < 3; c++) {
        const err = (channel[c] - palette[i * 3 + c]) / 16;
        current[at + dir * 3 + c] += err * 7;
        next[at - dir * 3 + c] += err * 3;
        next[at + c] += err * 5;
        next[at + dir * 3 + c] += err;
      }
    }
    [current, next] = [next, current.fill(0)];
  }
  return { palette, indices };
}

/** Compressione LZW della GIF: codici a lunghezza variabile, bit meno significativi per primi. */
export function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  let size = minCodeSize + 1;
  let next = eoi + 1;
  const table = new Map<number, number>();
  const emit = (code: number) => {
    buffer |= code << bits;
    bits += size;
    while (bits >= 8) {
      out.push(buffer & 255);
      buffer >>>= 8;
      bits -= 8;
    }
  };

  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const code = table.get(key);
    if (code !== undefined) {
      prefix = code;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      table.clear();
      size = minCodeSize + 1;
      next = eoi + 1;
    } else {
      if (next >= 1 << size) size++;
      table.set(key, next++);
    }
    prefix = k;
  }
  emit(prefix);
  // il decodificatore aggiunge una voce anche dopo l'ultimo codice: la larghezza di EOI ne tiene conto
  if (next >= 1 << size && size < 12) size++;
  emit(eoi);
  if (bits > 0) out.push(buffer & 255);
  return Uint8Array.from(out);
}

const u16 = (v: number): number[] => [v & 255, (v >> 8) & 255];
const ascii = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));

/** Intestazione, schermo logico e ripetizioni. Senza il blocco NETSCAPE2.0 l'animazione si vede una volta sola. */
export function gifHeader(width: number, height: number, plays: number): Uint8Array {
  const bytes = [...ascii('GIF89a'), ...u16(width), ...u16(height), 0x70, 0, 0];
  // il numero scritto è quante volte RIPETERE dopo la prima (0 = per sempre)
  if (plays !== 1) bytes.push(0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, ...u16(plays === 0 ? 0 : plays - 1), 0);
  return Uint8Array.from(bytes);
}

/** Un fotogramma a tutto schermo con la sua tavolozza locale. */
export function gifFrame(frame: Indexed, width: number, height: number, delayCs: number): Uint8Array {
  const colors = frame.palette.length / 3;
  const depth = Math.max(1, Math.ceil(Math.log2(colors)));
  const minCodeSize = Math.max(2, depth);
  const data = lzwEncode(frame.indices, minCodeSize);
  const tableBytes = 3 << depth;
  const out = new Uint8Array(8 + 10 + tableBytes + 1 + data.length + Math.ceil(data.length / 255) + 1);
  // estensione di controllo (disposal 1) e descrittore dell'immagine
  out.set([0x21, 0xf9, 4, 0x04, ...u16(delayCs), 0, 0, 0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0x80 | (depth - 1)]);
  out.set(frame.palette, 18);
  let at = 18 + tableBytes;
  out[at++] = minCodeSize;
  for (let i = 0; i < data.length; i += 255) {
    const block = data.subarray(i, i + 255);
    out[at++] = block.length;
    out.set(block, at);
    at += block.length;
  }
  return out;
}

export const GIF_TRAILER = Uint8Array.of(0x3b);
