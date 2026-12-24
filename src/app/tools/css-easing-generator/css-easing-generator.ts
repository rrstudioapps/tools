// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

// Curve di easing CSS: cubic-bezier, e linear() per molla e rimbalzo (CSS Easing Functions Level 2).

export interface Bezier {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Point {
  x: number;
  y: number;
}

export const Y_MIN = -2;
export const Y_MAX = 3;

const b = (x1: number, y1: number, x2: number, y2: number): Bezier => ({ x1, y1, x2, y2 });

/** Parole chiave CSS (valori della specifica). */
export const KEYWORDS: Record<string, Bezier> = {
  linear: b(0, 0, 1, 1),
  ease: b(0.25, 0.1, 0.25, 1),
  'ease-in': b(0.42, 0, 1, 1),
  'ease-out': b(0, 0, 0.58, 1),
  'ease-in-out': b(0.42, 0, 0.58, 1),
};

export const PRESETS: readonly { id: string; curve: Bezier }[] = [
  ...Object.entries(KEYWORDS).map(([id, curve]) => ({ id, curve })),
  { id: 'easeInSine', curve: b(0.12, 0, 0.39, 0) },
  { id: 'easeOutSine', curve: b(0.61, 1, 0.88, 1) },
  { id: 'easeInOutSine', curve: b(0.37, 0, 0.63, 1) },
  { id: 'easeInQuad', curve: b(0.11, 0, 0.5, 0) },
  { id: 'easeOutQuad', curve: b(0.5, 1, 0.89, 1) },
  { id: 'easeInOutQuad', curve: b(0.45, 0, 0.55, 1) },
  { id: 'easeInCubic', curve: b(0.32, 0, 0.67, 0) },
  { id: 'easeOutCubic', curve: b(0.33, 1, 0.68, 1) },
  { id: 'easeInOutCubic', curve: b(0.65, 0, 0.35, 1) },
  { id: 'easeInQuart', curve: b(0.5, 0, 0.75, 0) },
  { id: 'easeOutQuart', curve: b(0.25, 1, 0.5, 1) },
  { id: 'easeInOutQuart', curve: b(0.76, 0, 0.24, 1) },
  { id: 'easeInExpo', curve: b(0.7, 0, 0.84, 0) },
  { id: 'easeOutExpo', curve: b(0.16, 1, 0.3, 1) },
  { id: 'easeInOutExpo', curve: b(0.87, 0, 0.13, 1) },
  { id: 'easeInBack', curve: b(0.36, 0, 0.66, -0.56) },
  { id: 'easeOutBack', curve: b(0.34, 1.56, 0.64, 1) },
  { id: 'easeInOutBack', curve: b(0.68, -0.6, 0.32, 1.6) },
];

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Numero per CSS: punto decimale, niente zeri inutili né «-0». */
export function num(v: number, digits = 3): string {
  const s = String(Number(v.toFixed(digits)));
  return s === '-0' ? '0' : s;
}

export function bezierCss(c: Bezier): string {
  return `cubic-bezier(${num(c.x1)}, ${num(c.y1)}, ${num(c.x2)}, ${num(c.y2)})`;
}

/** Accetta una parola chiave, `cubic-bezier(a, b, c, d)` o i quattro numeri; null se non valido. */
export function parseBezier(text: string): Bezier | null {
  const t = text.trim().toLowerCase().replace(/;$/, '').trim();
  if (Object.hasOwn(KEYWORDS, t)) return { ...KEYWORDS[t] };
  const m = /^cubic-bezier\s*\((.*)\)$/.exec(t);
  const parts = (m ? m[1] : t).split(',').map((p) => p.trim());
  if (parts.length !== 4 || parts.some((p) => !/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(p))) return null;
  const [x1, y1, x2, y2] = parts.map(Number);
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) return null;
  if (y1 < Y_MIN || y1 > Y_MAX || y2 < Y_MIN || y2 > Y_MAX) return null;
  return { x1, y1, x2, y2 };
}

const axis = (t: number, p1: number, p2: number): number => 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3;

/** Avanzamento (y) al tempo x in [0, 1]. x(t) è monotona perché x1 e x2 stanno in [0, 1]: basta la bisezione. */
export function bezierAt(c: Bezier, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (axis(mid, c.x1, c.x2) < x) lo = mid;
    else hi = mid;
  }
  return axis((lo + hi) / 2, c.y1, c.y2);
}

// ---- molla ---------------------------------------------------------------------------------------------------

export interface Spring {
  stiffness: number;
  damping: number;
  mass: number;
}

export const SPRING_LIMITS = { stiffness: [1, 1000], damping: [1, 200], mass: [0.1, 10] } as const;
export const DEFAULT_SPRING: Spring = { stiffness: 180, damping: 12, mass: 1 };
/** Scarto dal valore finale sotto il quale la molla si considera ferma. */
const REST = 0.001;
export const MAX_SPRING_SECONDS = 20;

export const dampingRatio = (s: Spring): number => s.damping / (2 * Math.sqrt(s.stiffness * s.mass));

/** Posizione della molla al tempo t (secondi): parte da 0, ferma, e tende a 1. */
export function springAt(s: Spring, t: number): number {
  const w = Math.sqrt(s.stiffness / s.mass);
  const z = dampingRatio(s);
  if (Math.abs(z - 1) < 1e-6) return 1 - Math.exp(-w * t) * (1 + w * t);
  if (z < 1) {
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
  }
  const root = Math.sqrt(z * z - 1);
  const r1 = -w * (z - root);
  const r2 = -w * (z + root);
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

/** Secondi dopo i quali la molla resta entro lo 0,1% dal valore finale. */
export function springDuration(s: Spring): number {
  const w = Math.sqrt(s.stiffness / s.mass);
  const z = dampingRatio(s);
  // sotto lo smorzamento critico: inviluppo dell'oscillazione
  if (z < 1 - 1e-6) return Math.log(1 / (REST * Math.sqrt(1 - z * z))) / (z * w);
  // altrimenti l'avvicinamento è monotono: bisezione
  let hi = 1;
  while (1 - springAt(s, hi) > REST && hi < 1e5) hi *= 2;
  let lo = 0;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (1 - springAt(s, mid) > REST) lo = mid;
    else hi = mid;
  }
  return hi;
}

// ---- rimbalzo ------------------------------------------------------------------------------------------------

export interface Bounce {
  bounces: number;
  /** Frazione di velocità conservata a ogni urto. */
  elasticity: number;
}

export const BOUNCE_LIMITS = { bounces: [1, 8], elasticity: [0.1, 0.9] } as const;
export const DEFAULT_BOUNCE: Bounce = { bounces: 3, elasticity: 0.5 };

/** Durate dei tratti (caduta iniziale = 1): l'i-esimo rimbalzo dura 2·e^i. */
function bounceSpans({ bounces, elasticity }: Bounce): number[] {
  return [1, ...Array.from({ length: bounces }, (_, i) => 2 * elasticity ** (i + 1))];
}

/** Tratto `i` di una caduta, con u in [0, 1]. */
function bounceSegment(o: Bounce, i: number, u: number): number {
  if (i === 0) return u * u;
  // parabola con vertice a metà: altezza del rimbalzo = e^(2i)
  return 1 - o.elasticity ** (2 * i) * 4 * u * (1 - u);
}

// ---- linear() ------------------------------------------------------------------------------------------------

/** Ramer-Douglas-Peucker con errore verticale: la curva è una funzione del tempo. */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points];
  const keep = new Set<number>([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [a, z] = stack.pop()!;
    const p = points[a];
    const q = points[z];
    let worst = -1;
    let max = tolerance;
    for (let i = a + 1; i < z; i++) {
      const at = q.x === p.x ? p.y : p.y + ((q.y - p.y) * (points[i].x - p.x)) / (q.x - p.x);
      const d = Math.abs(points[i].y - at);
      if (d > max) {
        max = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep.add(worst);
      stack.push([a, worst], [worst, z]);
    }
  }
  return [...keep].sort((m, n) => m - n).map((i) => points[i]);
}

const TOLERANCE = 0.002;

export function springPoints(s: Spring): Point[] {
  const total = springDuration(s);
  const cycles = (total * Math.sqrt(s.stiffness / s.mass)) / (2 * Math.PI);
  const n = Math.round(clamp(cycles * 40, 200, 4000));
  const raw = Array.from({ length: n + 1 }, (_, i) => ({ x: i / n, y: i === n ? 1 : springAt(s, (total * i) / n) }));
  return simplify(raw, TOLERANCE);
}

/** Ogni tratto è semplificato a sé, così gli urti restano esattamente nei loro istanti. */
export function bouncePoints(o: Bounce): Point[] {
  const spans = bounceSpans(o);
  const total = spans.reduce((a, v) => a + v, 0);
  const out: Point[] = [{ x: 0, y: 0 }];
  let start = 0;
  spans.forEach((span, i) => {
    const raw = Array.from({ length: 61 }, (_, k) => ({ x: (start + (span * k) / 60) / total, y: bounceSegment(o, i, k / 60) }));
    out.push(...simplify(raw, TOLERANCE).slice(1));
    start += span;
  });
  out[out.length - 1] = { x: 1, y: 1 };
  return out;
}

/** `linear(…)` con la percentuale di ogni punto; gli estremi la hanno implicita (0% e 100%). */
export function linearCss(points: readonly Point[]): string {
  const stops = points.map((p, i) => (i === 0 || i === points.length - 1 ? num(p.y) : `${num(p.y)} ${num(p.x * 100, 2)}%`));
  return `linear(${stops.join(', ')})`;
}

/** Valore di una spezzata di punti al tempo x. */
export function linearAt(points: readonly Point[], x: number): number {
  if (x <= points[0].x) return points[0].y;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1];
    const q = points[i];
    if (x <= q.x) return q.x === p.x ? q.y : p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x);
  }
  return points[points.length - 1].y;
}
