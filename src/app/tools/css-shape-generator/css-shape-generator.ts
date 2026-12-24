// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

// Forme CSS e SVG: border-radius a 8 valori, blob, onde e clip-path.

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

function num(v: number): string {
  const s = String(Math.round(v * 10) / 10);
  return s === '-0' ? '0' : s;
}

/** Generatore pseudocasuale mulberry32: stesso seme, stessa forma. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const MAX_SEED = 999999;

// ---- border-radius -------------------------------------------------------------------------------------------

export type RadiusUnit = '%' | 'px';
export const RADIUS_MAX: Record<RadiusUnit, number> = { '%': 100, px: 500 };

/** Otto raggi: orizzontali (alto-sx, alto-dx, basso-dx, basso-sx) e poi i verticali nello stesso ordine. */
export type Radii = readonly number[];

export const RADIUS_PRESETS: readonly { id: string; radii: Radii }[] = [
  { id: 'rounded', radii: [12, 12, 12, 12, 12, 12, 12, 12] },
  { id: 'circle', radii: [50, 50, 50, 50, 50, 50, 50, 50] },
  { id: 'leaf', radii: [80, 0, 80, 0, 80, 0, 80, 0] },
  { id: 'drop', radii: [50, 50, 50, 0, 50, 50, 50, 0] },
  { id: 'organic', radii: [30, 70, 70, 30, 30, 30, 70, 70] },
];

/** Accorcia quattro valori con le regole delle scorciatoie CSS. */
function shorthand(values: readonly string[]): string {
  const [a, b, c, d] = values;
  if (d !== b) return `${a} ${b} ${c} ${d}`;
  if (c !== a) return `${a} ${b} ${c}`;
  return b === a ? a : `${a} ${b}`;
}

export function borderRadius(radii: Radii, unit: RadiusUnit): string {
  const text = radii.map((v) => (v === 0 ? '0' : num(v) + unit));
  const h = shorthand(text.slice(0, 4));
  const v = shorthand(text.slice(4, 8));
  return h === v ? h : `${h} / ${v}`;
}

export function parseRadii(text: string, unit: RadiusUnit): number[] | null {
  const parts = text.split(',');
  if (parts.length !== 8 || parts.some((p) => !/^\d{1,3}(\.\d+)?$/.test(p))) return null;
  return parts.map((p) => Math.min(Number(p), RADIUS_MAX[unit]));
}

// ---- blob ----------------------------------------------------------------------------------------------------

export const BLOB_SIZE = 200;
export const BLOB_POINTS = [3, 20] as const;

export interface Blob2d {
  points: number;
  /** Quanto i vertici si avvicinano al centro, da 0 (quasi un cerchio) a 100. */
  irregularity: number;
  seed: number;
}

export const DEFAULT_BLOB: Blob2d = { points: 7, irregularity: 40, seed: 42 };

/** Vertici attorno al centro, raccordati da una curva chiusa (Catmull-Rom scritta come Bézier cubiche). */
export function blobPath({ points, irregularity, seed }: Blob2d): string {
  const rnd = random(seed);
  const n = Math.round(clamp(points, ...BLOB_POINTS));
  const half = BLOB_SIZE / 2;
  const radius = BLOB_SIZE * 0.4;
  const pts = Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
    const r = radius * (1 - (clamp(irregularity, 0, 100) / 100) * 0.6 * rnd());
    return [half + r * Math.cos(angle), half + r * Math.sin(angle)];
  });
  const at = (i: number) => pts[(i + n) % n];
  const xy = (x: number, y: number) => `${num(x)} ${num(y)}`;
  let d = `M${xy(at(0)[0], at(0)[1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${xy(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)} ${xy(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)} ${xy(p2[0], p2[1])}`;
  }
  return d + 'Z';
}

// ---- onde ----------------------------------------------------------------------------------------------------

export const WAVE_WIDTH = 1440;
export const WAVE_HEIGHT = 320;
export const WAVE_COUNT = [1, 10] as const;
export const WAVE_AMPLITUDE = [0, 120] as const;
export const WAVE_LAYERS = [1, 3] as const;

export interface Wave {
  count: number;
  amplitude: number;
  /** 0 = onda regolare. */
  seed: number;
  layers: number;
  /** Onda appesa al bordo superiore invece che poggiata su quello inferiore. */
  flip: boolean;
}

export const DEFAULT_WAVE: Wave = { count: 3, amplitude: 60, seed: 0, layers: 1, flip: false };

/** Scostamento dei punti di controllo di mezza cosinusoide approssimata con una Bézier. */
const SINE = 0.3642;
const LAYER_STEP = 35;

export interface WaveLayer {
  d: string;
  opacity: number;
}

/** Strati dal più lontano (più trasparente) al più vicino. */
export function waveLayers(w: Wave): WaveLayer[] {
  const layers = Math.round(clamp(w.layers, ...WAVE_LAYERS));
  const halves = 2 * Math.round(clamp(w.count, ...WAVE_COUNT));
  const amplitude = clamp(w.amplitude, ...WAVE_AMPLITUDE);
  const dx = WAVE_WIDTH / halves;
  const edge = w.flip ? 0 : WAVE_HEIGHT;
  return Array.from({ length: layers }, (_, k) => {
    const rnd = random(w.seed + k);
    const base = WAVE_HEIGHT / 2 + (k - (layers - 1) / 2) * LAYER_STEP;
    const ys = Array.from({ length: halves + 1 }, (_, i) => {
      const factor = w.seed === 0 ? 1 : 0.35 + 0.65 * rnd();
      const y = base + ((i + k) % 2 === 0 ? -1 : 1) * amplitude * factor;
      return w.flip ? WAVE_HEIGHT - y : y;
    });
    let d = `M0 ${num(ys[0])}`;
    for (let i = 1; i <= halves; i++) {
      const x = i * dx;
      d += `C${num(x - dx + dx * SINE)} ${num(ys[i - 1])} ${num(x - dx * SINE)} ${num(ys[i])} ${num(x)} ${num(ys[i])}`;
    }
    d += `L${WAVE_WIDTH} ${edge}L0 ${edge}Z`;
    return { d, opacity: Math.round(((k + 1) / layers) * 100) / 100 };
  });
}

// ---- SVG -----------------------------------------------------------------------------------------------------

export function isHexColor(c: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(c);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function blobSvg(path: string, color: string): string {
  return `<svg xmlns="${SVG_NS}" viewBox="0 0 ${BLOB_SIZE} ${BLOB_SIZE}">\n  <path fill="${color}" d="${path}"/>\n</svg>`;
}

export function waveSvg(layers: readonly WaveLayer[], color: string): string {
  const paths = layers.map((l) => `  <path fill="${color}"${l.opacity < 1 ? ` fill-opacity="${l.opacity}"` : ''} d="${l.d}"/>`);
  return `<svg xmlns="${SVG_NS}" viewBox="0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}" preserveAspectRatio="none">\n${paths.join('\n')}\n</svg>`;
}

export function waveCss(svg: string): string {
  return `background-image: url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\n\s*/g, ''))}");\nbackground-repeat: no-repeat;\nbackground-size: 100% 100%;`;
}

// ---- clip-path -----------------------------------------------------------------------------------------------

export type ClipShape = 'polygon' | 'circle' | 'ellipse' | 'inset';
export type ClipPoint = readonly [number, number];

export const MIN_POINTS = 3;
export const MAX_POINTS = 20;

export const POLYGONS: readonly { id: string; points: string }[] = [
  { id: 'triangle', points: '50 0, 100 100, 0 100' },
  { id: 'trapezoid', points: '20 0, 80 0, 100 100, 0 100' },
  { id: 'parallelogram', points: '25 0, 100 0, 75 100, 0 100' },
  { id: 'rhombus', points: '50 0, 100 50, 50 100, 0 50' },
  { id: 'pentagon', points: '50 0, 100 38, 82 100, 18 100, 0 38' },
  { id: 'hexagon', points: '25 0, 75 0, 100 50, 75 100, 25 100, 0 50' },
  { id: 'octagon', points: '30 0, 70 0, 100 30, 100 70, 70 100, 30 100, 0 70, 0 30' },
  { id: 'star', points: '50 0, 61 35, 98 35, 68 57, 79 91, 50 70, 21 91, 32 57, 2 35, 39 35' },
  { id: 'arrow', points: '0 30, 60 30, 60 0, 100 50, 60 100, 60 70, 0 70' },
  { id: 'chevron', points: '75 0, 100 50, 75 100, 0 100, 25 50, 0 0' },
  { id: 'message', points: '0 0, 100 0, 100 75, 50 75, 25 100, 25 75, 0 75' },
];

/** «x y, x y, …» in percentuale (il simbolo % è facoltativo); null se non valido. */
export function parsePoints(text: string): ClipPoint[] | null {
  const items = text.split(',').map((s) => s.trim()).filter((s) => s !== '');
  if (items.length < MIN_POINTS || items.length > MAX_POINTS) return null;
  const out: ClipPoint[] = [];
  for (const item of items) {
    const m = /^(\d{1,3}(?:\.\d+)?)%?\s+(\d{1,3}(?:\.\d+)?)%?$/.exec(item);
    if (!m) return null;
    const x = Number(m[1]);
    const y = Number(m[2]);
    if (x > 100 || y > 100) return null;
    out.push([x, y]);
  }
  return out;
}

export const formatPoints = (points: readonly ClipPoint[]): string => points.map(([x, y]) => `${num(x)} ${num(y)}`).join(', ');

/** Nuovo punto a metà fra l'ultimo e il primo, così il contorno non cambia. */
export function addPoint(points: readonly ClipPoint[]): ClipPoint[] {
  if (points.length >= MAX_POINTS) return [...points];
  const a = points[points.length - 1];
  const b = points[0];
  return [...points, [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)]];
}

export interface ClipValues {
  r: number;
  rx: number;
  ry: number;
  cx: number;
  cy: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
  round: number;
}

export const DEFAULT_CLIP: ClipValues = { r: 50, rx: 50, ry: 35, cx: 50, cy: 50, top: 10, right: 10, bottom: 10, left: 10, round: 0 };

export function clipPath(shape: ClipShape, points: readonly ClipPoint[], v: ClipValues): string {
  const p = (n: number) => (n === 0 ? '0' : `${num(n)}%`);
  if (shape === 'circle') return `circle(${p(v.r)} at ${p(v.cx)} ${p(v.cy)})`;
  if (shape === 'ellipse') return `ellipse(${p(v.rx)} ${p(v.ry)} at ${p(v.cx)} ${p(v.cy)})`;
  if (shape === 'inset') {
    const sides = shorthand([p(v.top), p(v.right), p(v.bottom), p(v.left)]);
    return `inset(${sides}${v.round > 0 ? ` round ${p(v.round)}` : ''})`;
  }
  return `polygon(${points.map(([x, y]) => `${p(x)} ${p(y)}`).join(', ')})`;
}
