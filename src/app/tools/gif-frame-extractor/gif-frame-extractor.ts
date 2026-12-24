// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Lettura di GIF87a/GIF89a: blocchi, LZW, interlacciamento e metodi di smaltimento (disposal). */

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FRAMES = 2000;
/** Pixel totali dei fotogrammi composti (4 byte ciascuno in memoria). */
export const MAX_TOTAL_PIXELS = 80_000_000;
export const MAX_SHEET_PIXELS = 32_000_000;
export const MAX_SHEET_SIDE = 16_384;
export const LIMITS = { step: { min: 1, max: 1000 }, cols: { min: 1, max: 50 }, gap: { min: 0, max: 100 } } as const;

export type GifError = 'signature' | 'empty' | 'tooBig';

export class GifDecodeError extends Error {
  constructor(readonly code: GifError) {
    super(code);
  }
}

export interface GifFrame {
  /** Fotogramma intero, composto come lo mostra il browser (RGBA). */
  rgba: Uint8ClampedArray;
  /** Durata scritta nel file, in millisecondi. */
  delayMs: number;
  disposal: number;
  left: number;
  top: number;
  width: number;
  height: number;
  interlaced: boolean;
}

export interface Gif {
  width: number;
  height: number;
  frames: GifFrame[];
  /** Ripetizioni dell'estensione NETSCAPE: 0 = per sempre, null = estensione assente (una sola volta). */
  loop: number | null;
  /** 'data' = file incompleto o rovinato, 'limit' = fotogrammi oltre il limite. */
  truncated: 'data' | 'limit' | null;
}

/** Decompressione LZW della variante GIF. Restituisce quanti pixel sono stati scritti in `out`. */
export function lzwDecode(data: Uint8Array, minCodeSize: number, out: Uint8Array): number {
  if (minCodeSize < 1 || minCodeSize > 11) return 0;
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const prefix = new Int16Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4097);
  let size = minCodeSize + 1;
  let next = clear + 2;
  let prev = -1;
  let first = 0;
  let bits = 0;
  let count = 0;
  let pos = 0;
  let written = 0;
  while (written < out.length) {
    while (count < size) {
      if (pos >= data.length) return written;
      bits |= data[pos++] << count;
      count += 8;
    }
    const code = bits & ((1 << size) - 1);
    bits >>>= size;
    count -= size;
    if (code === clear) {
      size = minCodeSize + 1;
      next = clear + 2;
      prev = -1;
      continue;
    }
    if (code === end) break;
    if (prev === -1) {
      if (code >= clear) break;
      out[written++] = first = code;
      prev = code;
      continue;
    }
    if (code > next) break;
    let top = 0;
    let c = code;
    // codice non ancora in tabella: è la stringa precedente seguita dal suo primo simbolo
    if (code === next) {
      stack[top++] = first;
      c = prev;
    }
    while (c >= clear) {
      stack[top++] = suffix[c];
      c = prefix[c];
    }
    first = c;
    stack[top++] = c;
    while (top > 0 && written < out.length) out[written++] = stack[--top];
    if (next < 4096) {
      prefix[next] = prev;
      suffix[next] = first;
      next++;
      if (next === 1 << size && size < 12) size++;
    }
    prev = code;
  }
  return written;
}

/** Riga di destinazione di ogni riga letta, per un'immagine interlacciata (quattro passate). */
export function interlaceRows(height: number): number[] {
  const rows: number[] = [];
  for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = start; y < height; y += step) rows.push(y);
  return rows;
}

export function decodeGif(bytes: Uint8Array): Gif {
  const head = String.fromCharCode(...bytes.subarray(0, 6));
  if (head !== 'GIF87a' && head !== 'GIF89a') throw new GifDecodeError('signature');
  if (bytes.length < 13) throw new GifDecodeError('empty');
  let pos = 6;
  const byte = (): number => (pos < bytes.length ? bytes[pos++] : -1);
  const word = (): number => {
    const v = (bytes[pos] ?? 0) | ((bytes[pos + 1] ?? 0) << 8);
    pos += 2;
    return v;
  };
  const table = (flags: number): Uint8Array => {
    const length = 3 * (2 << (flags & 7));
    const t = bytes.subarray(pos, pos + length);
    pos += length;
    return t;
  };
  /** Unisce i sotto-blocchi fino al terminatore; `complete` è false se il file finisce prima. */
  const subBlocks = (): { data: Uint8Array; complete: boolean } => {
    const parts: Uint8Array[] = [];
    let total = 0;
    let complete = false;
    for (;;) {
      const n = byte();
      if (n <= 0) {
        complete = n === 0;
        break;
      }
      const part = bytes.subarray(pos, pos + n);
      pos += n;
      parts.push(part);
      total += part.length;
    }
    const data = new Uint8Array(total);
    let at = 0;
    for (const p of parts) {
      data.set(p, at);
      at += p.length;
    }
    return { data, complete };
  };

  let width = word();
  let height = word();
  const flags = byte();
  pos += 2; // colore di sfondo e proporzioni dei pixel: i browser li ignorano
  const globalTable = flags & 0x80 ? table(flags) : null;

  const frames: GifFrame[] = [];
  let loop: number | null = null;
  let truncated: Gif['truncated'] = null;
  let delay = 0;
  let disposal = 0;
  let transparent = -1;
  let canvas: Uint8ClampedArray | null = null;

  for (;;) {
    const block = byte();
    if (block === 0x3b) break;
    if (block === 0x21) {
      const label = byte();
      const { data, complete } = subBlocks();
      if (label === 0xf9 && data.length >= 4) {
        disposal = (data[0] >> 2) & 7;
        delay = data[1] | (data[2] << 8);
        transparent = data[0] & 1 ? data[3] : -1;
      } else if (label === 0xff && data.length >= 14 && /^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(String.fromCharCode(...data.subarray(0, 11))) && data[11] === 1) {
        loop = data[12] | (data[13] << 8);
      }
      if (complete) continue;
      truncated = 'data';
      break;
    }
    if (block !== 0x2c || pos + 9 > bytes.length) {
      truncated = 'data';
      break;
    }
    const left = word();
    const top = word();
    const w = word();
    const h = word();
    const local = byte();
    const colors = local & 0x80 ? table(local) : globalTable;
    const minCodeSize = byte();
    const { data, complete } = subBlocks();
    if (!width || !height) {
      width = left + w;
      height = top + h;
    }
    const area = width * height;
    if (area === 0 || area > MAX_TOTAL_PIXELS || w * h > MAX_TOTAL_PIXELS) throw new GifDecodeError('tooBig');
    if (frames.length >= MAX_FRAMES || area * (frames.length + 1) > MAX_TOTAL_PIXELS) {
      truncated = 'limit';
      break;
    }
    const indices = new Uint8Array(w * h);
    const written = lzwDecode(data, minCodeSize, indices);
    if (written === 0 && w * h > 0) {
      truncated = 'data';
      break;
    }
    canvas ??= new Uint8ClampedArray(area * 4);
    const previous: Uint8ClampedArray | null = disposal === 3 ? canvas.slice() : null;
    const interlaced = (local & 0x40) !== 0;
    const rows = interlaced ? interlaceRows(h) : null;
    for (let line = 0; line < h; line++) {
      const y = top + (rows ? rows[line] : line);
      if (y >= height) continue;
      for (let x = 0; x < w && left + x < width; x++) {
        const i = line * w + x;
        if (i >= written) break;
        const index = indices[i];
        if (index === transparent || !colors || index * 3 + 2 >= colors.length) continue;
        const o = (y * width + left + x) * 4;
        canvas[o] = colors[index * 3];
        canvas[o + 1] = colors[index * 3 + 1];
        canvas[o + 2] = colors[index * 3 + 2];
        canvas[o + 3] = 255;
      }
    }
    frames.push({ rgba: canvas.slice(), delayMs: delay * 10, disposal, left, top, width: w, height: h, interlaced });
    if (disposal === 2) {
      // come i browser: l'area del fotogramma torna trasparente
      for (let y = top; y < Math.min(height, top + h); y++) canvas.fill(0, (y * width + left) * 4, (y * width + Math.min(width, left + w)) * 4);
    } else if (previous) {
      canvas = previous;
    }
    delay = 0;
    disposal = 0;
    transparent = -1;
    if (!complete || written < w * h) {
      truncated = 'data';
      if (!complete) break;
    }
  }
  if (frames.length === 0) throw new GifDecodeError('empty');
  return { width, height, frames, loop, truncated };
}

/** Istante di inizio di ogni fotogramma, in millisecondi. */
export function startTimes(delays: readonly number[]): number[] {
  let t = 0;
  return delays.map((d) => {
    const start = t;
    t += d;
    return start;
  });
}

/** Indici dei fotogrammi da esportare: uno ogni `step`, a partire dal primo. */
export function pickFrames(count: number, step: number): number[] {
  const out: number[] = [];
  if (!Number.isInteger(step) || step < 1) return out;
  for (let i = 0; i < count; i += step) out.push(i);
  return out;
}

export interface Sheet {
  width: number;
  height: number;
  cols: number;
  cells: { x: number; y: number }[];
}

export type SheetError = 'settings' | 'size';

/** Posizioni delle celle del foglio unico; lo spazio separa le celle, non fa da bordo. */
export function sheetLayout(count: number, w: number, h: number, cols: number, gap: number): Sheet | SheetError {
  const ok = (v: number, r: { min: number; max: number }) => Number.isInteger(v) && v >= r.min && v <= r.max;
  if (!ok(cols, LIMITS.cols) || !ok(gap, LIMITS.gap) || count < 1) return 'settings';
  const c = Math.min(cols, count);
  const rows = Math.ceil(count / c);
  const width = c * w + (c - 1) * gap;
  const height = rows * h + (rows - 1) * gap;
  if (width > MAX_SHEET_SIDE || height > MAX_SHEET_SIDE || width * height > MAX_SHEET_PIXELS) return 'size';
  return { width, height, cols: c, cells: Array.from({ length: count }, (_, i) => ({ x: (i % c) * (w + gap), y: Math.floor(i / c) * (h + gap) })) };
}

/** Nome del file di un fotogramma, numerato da 1 con zeri iniziali. */
export function frameName(base: string, index: number, count: number): string {
  return `${base}-${String(index + 1).padStart(Math.max(3, String(count).length), '0')}.png`;
}

export const baseName = (name: string, fallback: string): string => name.replace(/\.gif$/i, '').replace(/[\\/:*?"<>|]/g, '_').trim() || fallback;

/** Tabella dei tempi: `header` sono le tre intestazioni (fotogramma, inizio, durata). */
export function timingsCsv(delays: readonly number[], header: readonly string[], separator: string): string {
  const starts = startTimes(delays);
  return [header, ...delays.map((d, i) => [i + 1, starts[i], d])].map((r) => r.join(separator)).join('\r\n') + '\r\n';
}
