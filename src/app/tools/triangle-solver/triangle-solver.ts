// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Risoluzione dei triangoli da tre elementi (angoli in gradi). Convenzione: il lato `a` è opposto al vertice `A`,
 * `b` a `B`, `c` a `C`.
 */
export const CASES = ['sss', 'sas', 'asa', 'aas', 'ssa'] as const;
export type TriCase = (typeof CASES)[number];

/** Grandezze richieste da ogni caso, nell'ordine dei tre campi. Le maiuscole sono angoli. */
export const FIELDS: Record<TriCase, readonly [string, string, string]> = {
  sss: ['a', 'b', 'c'],
  sas: ['a', 'b', 'C'],
  asa: ['A', 'B', 'c'],
  aas: ['A', 'B', 'a'],
  ssa: ['a', 'b', 'A'],
};

export const MIN_SIDE = 1e-9;
export const MAX_SIDE = 1e12;

export type TriError = 'side' | 'angle' | 'angleSum' | 'inequality' | 'none';

export type SideKind = 'equilateral' | 'isosceles' | 'scalene';
export type AngleKind = 'acute' | 'right' | 'obtuse';

export interface Triangle {
  a: number;
  b: number;
  c: number;
  A: number;
  B: number;
  C: number;
  area: number;
  perimeter: number;
  /** Altezze relative ad a, b, c. */
  ha: number;
  hb: number;
  hc: number;
  /** Mediane relative ad a, b, c. */
  ma: number;
  mb: number;
  mc: number;
  /** Raggio del cerchio inscritto e di quello circoscritto. */
  r: number;
  R: number;
  sides: SideKind;
  angles: AngleKind;
}

export type TriResult = { ok: true; solutions: Triangle[] } | { ok: false; error: TriError };

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const sin = (d: number) => Math.sin(rad(d));

/** Area dai tre lati con la formula di Erone nella forma di Kahan (stabile anche per triangoli schiacciati). */
function heron(a: number, b: number, c: number): number {
  const [x, y, z] = [a, b, c].sort((p, q) => q - p);
  const p = (x + (y + z)) * (z - (x - y)) * (z + (x - y)) * (x + (y - z));
  return Math.sqrt(Math.max(0, p)) / 4;
}

function build(a: number, b: number, c: number, A: number, B: number, C: number, area: number): Triangle {
  const perimeter = a + b + c;
  const same = (p: number, q: number) => Math.abs(p - q) <= 1e-9 * Math.max(p, q);
  const equal = Number(same(a, b)) + Number(same(b, c)) + Number(same(a, c));
  const max = Math.max(A, B, C);
  const median = (p: number, q: number, opp: number) => Math.sqrt(Math.max(0, 2 * p * p + 2 * q * q - opp * opp)) / 2;
  return {
    a, b, c, A, B, C, area, perimeter,
    ha: (2 * area) / a,
    hb: (2 * area) / b,
    hc: (2 * area) / c,
    ma: median(b, c, a),
    mb: median(a, c, b),
    mc: median(a, b, c),
    r: (2 * area) / perimeter,
    R: a / (2 * sin(A)),
    sides: equal === 3 ? 'equilateral' : equal > 0 ? 'isosceles' : 'scalene',
    angles: Math.abs(max - 90) < 1e-7 ? 'right' : max > 90 ? 'obtuse' : 'acute',
  };
}

function fromSides(a: number, b: number, c: number): TriResult {
  const [x, y, z] = [a, b, c].sort((p, q) => q - p);
  if (y + z - x <= x * 1e-12) return { ok: false, error: 'inequality' };
  const area = heron(a, b, c);
  // atan2 resta preciso anche vicino a 0° e 180°, dove l'arcocoseno perde cifre
  const angle = (opp: number, p: number, q: number) => deg(Math.atan2(4 * area, p * p + q * q - opp * opp));
  return { ok: true, solutions: [build(a, b, c, angle(a, b, c), angle(b, a, c), angle(c, a, b), area)] };
}

function fromAngles(A: number, B: number, C: number, side: number, which: 'a' | 'c'): TriResult {
  const k = side / sin(which === 'a' ? A : C);
  const [a, b, c] = [k * sin(A), k * sin(B), k * sin(C)];
  return { ok: true, solutions: [build(a, b, c, A, B, C, (b * c * sin(A)) / 2)] };
}

/** Due lati e l'angolo opposto al primo: zero, una o due soluzioni. */
function ambiguous(a: number, b: number, A: number): TriResult {
  let s = (b * sin(A)) / a;
  if (s > 1 + 1e-12) return { ok: false, error: 'none' };
  if (Math.abs(s - 1) <= 1e-12) s = 1;
  const first = deg(Math.asin(s));
  const candidates = s === 1 ? [90] : [first, 180 - first];
  const solutions = candidates
    .filter((B) => 180 - A - B > 1e-9)
    .map((B) => {
      const C = 180 - A - B;
      const c = (a * sin(C)) / sin(A);
      return build(a, b, c, A, B, C, (a * b * sin(C)) / 2);
    });
  return solutions.length ? { ok: true, solutions } : { ok: false, error: 'none' };
}

/** Risolve il triangolo; i tre valori seguono l'ordine di `FIELDS[kind]`. */
export function solveTriangle(kind: TriCase, values: readonly [number, number, number]): TriResult {
  for (let i = 0; i < 3; i++) {
    const v = values[i];
    if (/[A-C]/.test(FIELDS[kind][i])) {
      if (!(v > 1e-6 && v < 180 - 1e-6)) return { ok: false, error: 'angle' };
    } else if (!(v >= MIN_SIDE && v <= MAX_SIDE)) return { ok: false, error: 'side' };
  }
  const [x, y, z] = values;
  switch (kind) {
    case 'sss':
      return fromSides(x, y, z);
    case 'sas': {
      // forma del teorema del coseno che non perde cifre per angoli piccoli
      const c = Math.sqrt((x - y) ** 2 + 4 * x * y * sin(z / 2) ** 2);
      const area = (x * y * sin(z)) / 2;
      const A = deg(Math.atan2(x * sin(z), y - x * Math.cos(rad(z))));
      return { ok: true, solutions: [build(x, y, c, A, 180 - z - A, z, area)] };
    }
    case 'asa':
    case 'aas': {
      const C = 180 - x - y;
      if (C <= 1e-6) return { ok: false, error: 'angleSum' };
      return fromAngles(x, y, C, z, kind === 'asa' ? 'c' : 'a');
    }
    case 'ssa':
      return ambiguous(x, y, z);
  }
}

export interface Point {
  x: number;
  y: number;
}

export interface Drawing {
  points: string;
  vertices: (Point & { name: string })[];
  sides: (Point & { name: string })[];
}

export const DRAW_W = 320;
export const DRAW_H = 240;

/** Coordinate per il disegno: AB è la base, il triangolo è centrato e scalato nel riquadro. */
export function drawing(t: Triangle): Drawing {
  const raw = [
    { x: 0, y: 0 },
    { x: t.c, y: 0 },
    { x: t.b * Math.cos(rad(t.A)), y: t.b * sin(t.A) },
  ];
  const xs = raw.map((p) => p.x);
  const minX = Math.min(...xs);
  const w = Math.max(...xs) - minX;
  const h = raw[2].y;
  const pad = 30;
  const k = Math.min((DRAW_W - 2 * pad) / w, (DRAW_H - 2 * pad) / h);
  const pts = raw.map((p) => ({
    x: (DRAW_W - w * k) / 2 + (p.x - minX) * k,
    y: (DRAW_H + h * k) / 2 - p.y * k,
  }));
  const g = { x: (pts[0].x + pts[1].x + pts[2].x) / 3, y: (pts[0].y + pts[1].y + pts[2].y) / 3 };
  const out = (p: Point, d: number): Point => {
    const len = Math.hypot(p.x - g.x, p.y - g.y) || 1;
    return { x: p.x + ((p.x - g.x) / len) * d, y: p.y + ((p.y - g.y) / len) * d };
  };
  const mid = (i: number, j: number): Point => ({ x: (pts[i].x + pts[j].x) / 2, y: (pts[i].y + pts[j].y) / 2 });
  return {
    points: pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),
    vertices: ['A', 'B', 'C'].map((name, i) => ({ name, ...out(pts[i], 14) })),
    sides: [
      { name: 'a', ...out(mid(1, 2), 13) },
      { name: 'b', ...out(mid(0, 2), 13) },
      { name: 'c', ...out(mid(0, 1), 13) },
    ],
  };
}
