// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Impaginazione di uno sprite sheet e testi CSS / JSON che lo descrivono (logica pura). */

export const LAYOUTS = ['packed', 'row', 'column', 'grid'] as const;
export type Layout = (typeof LAYOUTS)[number];

export const LIMITS = {
  padding: { min: 0, max: 64 },
  margin: { min: 0, max: 64 },
  columns: { min: 1, max: 50 },
} as const;
export type NumberKey = keyof typeof LIMITS;

export const MAX_SPRITES = 500;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Lato e superficie massimi del foglio: oltre, i browser non sanno disegnare il canvas. */
export const MAX_SHEET_SIDE = 8192;
export const MAX_SHEET_PIXELS = 32_000_000;
export const PREFIX_MAX = 40;

export interface SheetSettings {
  layout: Layout;
  /** Spazio fra uno sprite e l'altro. */
  padding: number;
  /** Bordo vuoto attorno al foglio. */
  margin: number;
  columns: number;
  /** Le immagini di partenza sono a doppia risoluzione: si crea anche il foglio 1x. */
  retina: boolean;
  prefix: string;
}
export const DEFAULT_SETTINGS: SheetSettings = { layout: 'packed', padding: 2, margin: 0, columns: 4, retina: false, prefix: 'sprite' };

export interface Source {
  name: string;
  width: number;
  height: number;
}
export interface Frame {
  /** Nome per classe CSS e chiave JSON, unico. */
  name: string;
  /** Posizione dell'immagine di partenza nell'elenco. */
  index: number;
  x: number;
  y: number;
  /** Misure in unità del foglio 1x. */
  w: number;
  h: number;
  /** Misure dell'immagine di partenza. */
  sw: number;
  sh: number;
}
export interface Sheet {
  width: number;
  height: number;
  /** 2 con le immagini retina, altrimenti 1. */
  scale: 1 | 2;
  frames: Frame[];
}

export function clampNumber(key: NumberKey, value: string, fallback: number): number {
  const n = value.trim() === '' ? NaN : Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, n));
}

export function isValidPrefix(value: string): boolean {
  return value.length <= PREFIX_MAX && /^[a-z_][a-z0-9_-]*$/i.test(value);
}

/** «Icone/Freccia Su@2x.png» → «freccia-su». */
export function className(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '').replace(/@[23]x$/i, '');
  const slug = base
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'img';
}

/** Nomi unici: ai doppioni si aggiunge -2, -3… */
export function uniqueNames(fileNames: readonly string[]): string[] {
  const used = new Set<string>();
  return fileNames.map((file) => {
    const base = className(file);
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}-${i}`;
    used.add(name);
    return name;
  });
}

interface Box {
  w: number;
  h: number;
}
type Point = { x: number; y: number };

/**
 * Impacchettamento «skyline»: ogni rettangolo va nel punto più basso (poi più a sinistra) del profilo
 * già occupato. I rettangoli vanno passati dal più alto al più basso.
 */
function skyline(boxes: readonly Box[], width: number): Point[] {
  let line: { x: number; y: number; w: number }[] = [{ x: 0, y: 0, w: width }];
  return boxes.map((box) => {
    let best: Point = { x: 0, y: Infinity };
    for (let i = 0; i < line.length; i++) {
      const x = line[i].x;
      if (x + box.w > width) break;
      let y = 0;
      for (let j = i; j < line.length && line[j].x < x + box.w; j++) y = Math.max(y, line[j].y);
      if (y < best.y) best = { x, y };
    }
    const end = best.x + box.w;
    const next = [{ x: best.x, y: best.y + box.h, w: box.w }];
    for (const s of line) {
      if (s.x < best.x) next.push({ x: s.x, y: s.y, w: Math.min(s.w, best.x - s.x) });
      if (s.x + s.w > end) {
        const from = Math.max(s.x, end);
        next.push({ x: from, y: s.y, w: s.x + s.w - from });
      }
    }
    line = next.sort((a, b) => a.x - b.x);
    return best;
  });
}

/** Prova diverse larghezze e tiene il foglio di superficie minore (a parità, il più quadrato). */
function pack(boxes: readonly Box[]): Point[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b].h - boxes[a].h || boxes[b].w - boxes[a].w || a - b);
  const sorted = order.map((i) => boxes[i]);
  const widest = Math.max(...boxes.map((b) => b.w));
  const total = boxes.reduce((t, b) => t + b.w, 0);
  const side = Math.sqrt(boxes.reduce((t, b) => t + b.w * b.h, 0));
  const widths = new Set<number>([widest, total]);
  for (let k = 0.6; k <= 2.5; k += 0.05) widths.add(Math.min(total, Math.max(widest, Math.ceil(side * k))));
  // le somme dei primi sprite affiancati: con misure uguali danno le griglie esatte
  let sum = 0;
  for (const b of sorted) {
    sum += b.w;
    if (sum >= widest && sum <= side * 2.5) widths.add(sum);
  }

  // più largo del canvas non si potrebbe disegnare: si va a capo
  const limit = Math.max(widest, MAX_SHEET_SIDE);
  let best: { points: Point[]; area: number; long: number } | null = null;
  for (const width of new Set([...widths].map((w) => Math.min(w, limit)))) {
    const points = skyline(sorted, width);
    let w = 0;
    let h = 0;
    points.forEach((p, i) => {
      w = Math.max(w, p.x + sorted[i].w);
      h = Math.max(h, p.y + sorted[i].h);
    });
    const area = w * h;
    const long = Math.max(w, h);
    if (!best || area < best.area || (area === best.area && long < best.long)) best = { points, area, long };
  }
  const out: Point[] = new Array(boxes.length);
  order.forEach((original, i) => (out[original] = best!.points[i]));
  return out;
}

function place(boxes: readonly Box[], s: SheetSettings): Point[] {
  if (s.layout === 'packed') return pack(boxes.map((b) => ({ w: b.w + s.padding, h: b.h + s.padding })));
  const columns = s.layout === 'row' ? boxes.length : s.layout === 'column' ? 1 : s.columns;
  // griglia a celle tutte uguali, comode per le animazioni; in riga e colonna ogni sprite tiene la sua misura
  const cell = s.layout === 'grid' ? { w: Math.max(...boxes.map((b) => b.w)), h: Math.max(...boxes.map((b) => b.h)) } : null;
  let x = 0;
  let y = 0;
  return boxes.map((b, i) => {
    if (cell) return { x: (i % columns) * (cell.w + s.padding), y: Math.floor(i / columns) * (cell.h + s.padding) };
    const p = { x, y };
    if (s.layout === 'row') x += b.w + s.padding;
    else y += b.h + s.padding;
    return p;
  });
}

export function layoutSheet(sources: readonly Source[], s: SheetSettings): Sheet {
  const scale = s.retina ? 2 : 1;
  if (sources.length === 0) return { width: 0, height: 0, scale, frames: [] };
  const names = uniqueNames(sources.map((x) => x.name));
  const boxes = sources.map((x) => ({ w: Math.ceil(x.width / scale), h: Math.ceil(x.height / scale) }));
  const points = place(boxes, s);
  const frames = sources.map((src, i): Frame => ({
    name: names[i],
    index: i,
    x: points[i].x + s.margin,
    y: points[i].y + s.margin,
    w: boxes[i].w,
    h: boxes[i].h,
    sw: src.width,
    sh: src.height,
  }));
  return {
    width: Math.max(...frames.map((f) => f.x + f.w)) + s.margin,
    height: Math.max(...frames.map((f) => f.y + f.h)) + s.margin,
    scale,
    frames,
  };
}

/** Vero se il foglio più grande (2x con la retina) si può disegnare. */
export function fitsCanvas(sheet: Sheet): boolean {
  const w = sheet.width * sheet.scale;
  const h = sheet.height * sheet.scale;
  return w <= MAX_SHEET_SIDE && h <= MAX_SHEET_SIDE && w * h <= MAX_SHEET_PIXELS;
}

export const IMAGE_1X = 'sprite.png';
export const IMAGE_2X = 'sprite@2x.png';

const px = (n: number) => (n === 0 ? '0' : `${n}px`);
const minus = (n: number) => (n === 0 ? '0' : `-${n}px`);

export function toCss(sheet: Sheet, prefix: string): string {
  const rules = [`.${prefix} {\n  display: inline-block;\n  background-image: url('${IMAGE_1X}');\n  background-repeat: no-repeat;\n}`];
  for (const f of sheet.frames) {
    rules.push(`.${prefix}-${f.name} {\n  width: ${px(f.w)};\n  height: ${px(f.h)};\n  background-position: ${minus(f.x)} ${minus(f.y)};\n}`);
  }
  if (sheet.scale === 2) {
    rules.push(
      `@media (-webkit-min-device-pixel-ratio: 1.5), (min-resolution: 144dpi) {\n  .${prefix} {\n    background-image: url('${IMAGE_2X}');\n    background-size: ${px(sheet.width)} ${px(sheet.height)};\n  }\n}`,
    );
  }
  return rules.join('\n\n') + '\n';
}

/** Formato «hash» letto dai motori di gioco; `scale` 2 descrive il foglio retina. */
export function toJson(sheet: Sheet, scale: 1 | 2): string {
  const frames = Object.fromEntries(
    sheet.frames.map((f) => {
      // nel foglio 2x ogni immagine conserva le sue misure esatte
      const w = scale === 2 ? f.sw : f.w;
      const h = scale === 2 ? f.sh : f.h;
      return [
        f.name,
        {
          frame: { x: f.x * scale, y: f.y * scale, w, h },
          rotated: false,
          trimmed: false,
          spriteSourceSize: { x: 0, y: 0, w, h },
          sourceSize: { w, h },
        },
      ];
    }),
  );
  const meta = {
    image: scale === 2 ? IMAGE_2X : IMAGE_1X,
    size: { w: sheet.width * scale, h: sheet.height * scale },
    scale: String(scale),
  };
  return JSON.stringify({ frames, meta }, null, 2) + '\n';
}
