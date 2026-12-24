// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Aree, perimetri, volumi e superfici di venti figure, con formula inversa per la dimensione principale: logica pura.

export type DimKey = 'l' | 'a' | 'b' | 'c' | 'base' | 'side' | 'h' | 'B' | 'bm' | 'd1' | 'd2' | 'r' | 'R' | 'sa' | 'sb' | 'n' | 'angle';
export type OutKey =
  | 'area' | 'perimeter' | 'circumference' | 'diagonal' | 'diameter' | 'height' | 'side' | 'leg' | 'hypotenuse' | 'arc' | 'chord'
  | 'apothem' | 'circumradius' | 'volume' | 'surface' | 'lateral' | 'slant';
export type ShapeId =
  | 'square' | 'rectangle' | 'parallelogram' | 'equilateral' | 'rightTriangle' | 'isosceles' | 'rhombus' | 'trapezoid' | 'circle'
  | 'sector' | 'annulus' | 'ellipse' | 'polygon' | 'cube' | 'box' | 'cylinder' | 'cone' | 'sphere' | 'pyramid' | 'torus';
export type GeoError = 'missing' | 'positive' | 'tooBig' | 'angle' | 'sides' | 'slantSide' | 'ring' | 'torus' | 'noSolution';

export interface Row {
  key: OutKey;
  formula: string;
  value: number;
  /** Esponente dell'unità di misura: 1 lunghezza, 2 superficie, 3 volume. */
  power: 1 | 2 | 3;
}

type Dims = Partial<Record<DimKey, number>>;
type D = Record<DimKey, number>;

export interface Shape {
  id: ShapeId;
  solid: boolean;
  dims: readonly DimKey[];
  /** Valori iniziali, nello stesso ordine di `dims`. */
  defaults: readonly string[];
  /** Dimensione ricavata dalla formula inversa, a partire dall'area (figure piane) o dal volume (solidi). */
  main: DimKey;
  inverseFormula: string;
  inverse(target: number, d: D): number;
  rows(d: D): Row[];
  check?(d: D): GeoError | null;
}

export const MAX_DIM = 1e9;
export const MAX_SIDES = 1000;

const { PI, sqrt, cbrt, tan, sin, hypot } = Math;
const len = (key: OutKey, formula: string, value: number): Row => ({ key, formula, value, power: 1 });
const area = (formula: string, value: number, key: OutKey = 'area'): Row => ({ key, formula, value, power: 2 });
const vol = (formula: string, value: number): Row => ({ key: 'volume', formula, value, power: 3 });

export const SHAPES: readonly Shape[] = [
  {
    id: 'square', solid: false, dims: ['l'], defaults: ['5'], main: 'l', inverseFormula: 'l = √A', inverse: (A) => sqrt(A),
    rows: ({ l }) => [area('A = l²', l * l), len('perimeter', 'P = 4·l', 4 * l), len('diagonal', 'd = l·√2', l * Math.SQRT2)],
  },
  {
    id: 'rectangle', solid: false, dims: ['a', 'b'], defaults: ['6', '4'], main: 'a', inverseFormula: 'a = A ÷ b', inverse: (A, { b }) => A / b,
    rows: ({ a, b }) => [area('A = a·b', a * b), len('perimeter', 'P = 2·(a + b)', 2 * (a + b)), len('diagonal', 'd = √(a² + b²)', hypot(a, b))],
  },
  {
    id: 'parallelogram', solid: false, dims: ['base', 'h', 'side'], defaults: ['8', '4', '5'], main: 'base', inverseFormula: 'b = A ÷ h', inverse: (A, { h }) => A / h,
    check: ({ h, side }) => (side < h ? 'slantSide' : null),
    rows: ({ base, h, side }) => [area('A = b·h', base * h), len('perimeter', 'P = 2·(b + s)', 2 * (base + side))],
  },
  {
    id: 'equilateral', solid: false, dims: ['l'], defaults: ['6'], main: 'l', inverseFormula: 'l = √(4·A ÷ √3)', inverse: (A) => sqrt((4 * A) / sqrt(3)),
    rows: ({ l }) => [area('A = l²·√3 ÷ 4', (l * l * sqrt(3)) / 4), len('perimeter', 'P = 3·l', 3 * l), len('height', 'h = l·√3 ÷ 2', (l * sqrt(3)) / 2)],
  },
  {
    id: 'rightTriangle', solid: false, dims: ['a', 'b'], defaults: ['3', '4'], main: 'a', inverseFormula: 'a = 2·A ÷ b', inverse: (A, { b }) => (2 * A) / b,
    rows: ({ a, b }) => {
      const c = hypot(a, b);
      return [area('A = a·b ÷ 2', (a * b) / 2), len('hypotenuse', 'c = √(a² + b²)', c), len('perimeter', 'P = a + b + c', a + b + c)];
    },
  },
  {
    id: 'isosceles', solid: false, dims: ['base', 'h'], defaults: ['6', '4'], main: 'base', inverseFormula: 'b = 2·A ÷ h', inverse: (A, { h }) => (2 * A) / h,
    rows: ({ base, h }) => {
      const s = hypot(h, base / 2);
      return [area('A = b·h ÷ 2', (base * h) / 2), len('leg', 's = √(h² + (b ÷ 2)²)', s), len('perimeter', 'P = b + 2·s', base + 2 * s)];
    },
  },
  {
    id: 'rhombus', solid: false, dims: ['d1', 'd2'], defaults: ['8', '6'], main: 'd1', inverseFormula: 'd₁ = 2·A ÷ d₂', inverse: (A, { d2 }) => (2 * A) / d2,
    rows: ({ d1, d2 }) => {
      const l = hypot(d1 / 2, d2 / 2);
      return [area('A = d₁·d₂ ÷ 2', (d1 * d2) / 2), len('side', 'l = √((d₁ ÷ 2)² + (d₂ ÷ 2)²)', l), len('perimeter', 'P = 4·l', 4 * l)];
    },
  },
  {
    id: 'trapezoid', solid: false, dims: ['B', 'bm', 'h'], defaults: ['10', '4', '4'], main: 'h', inverseFormula: 'h = 2·A ÷ (B + b)', inverse: (A, { B, bm }) => (2 * A) / (B + bm),
    rows: ({ B, bm, h }) => {
      const s = hypot(h, (B - bm) / 2);
      return [area('A = (B + b)·h ÷ 2', ((B + bm) * h) / 2), len('leg', 's = √(h² + ((B − b) ÷ 2)²)', s), len('perimeter', 'P = B + b + 2·s', B + bm + 2 * s)];
    },
  },
  {
    id: 'circle', solid: false, dims: ['r'], defaults: ['5'], main: 'r', inverseFormula: 'r = √(A ÷ π)', inverse: (A) => sqrt(A / PI),
    rows: ({ r }) => [area('A = π·r²', PI * r * r), len('circumference', 'C = 2·π·r', 2 * PI * r), len('diameter', 'd = 2·r', 2 * r)],
  },
  {
    id: 'sector', solid: false, dims: ['r', 'angle'], defaults: ['6', '60'], main: 'r', inverseFormula: 'r = √(360·A ÷ (π·θ))', inverse: (A, { angle }) => sqrt((360 * A) / (PI * angle)),
    rows: ({ r, angle }) => {
      const L = (PI * r * angle) / 180;
      return [
        area('A = π·r²·θ ÷ 360', (PI * r * r * angle) / 360),
        len('arc', 'L = π·r·θ ÷ 180', L),
        len('chord', 'k = 2·r·sin(θ ÷ 2)', angle === 360 ? 0 : 2 * r * sin((angle * PI) / 360)),
        len('perimeter', 'P = L + 2·r', L + 2 * r),
      ];
    },
  },
  {
    id: 'annulus', solid: false, dims: ['R', 'r'], defaults: ['5', '3'], main: 'R', inverseFormula: 'R = √(A ÷ π + r²)', inverse: (A, { r }) => sqrt(A / PI + r * r),
    check: ({ R, r }) => (r >= R ? 'ring' : null),
    rows: ({ R, r }) => [area('A = π·(R² − r²)', PI * (R - r) * (R + r)), len('perimeter', 'P = 2·π·(R + r)', 2 * PI * (R + r))],
  },
  {
    id: 'ellipse', solid: false, dims: ['sa', 'sb'], defaults: ['5', '3'], main: 'sa', inverseFormula: 'a = A ÷ (π·b)', inverse: (A, { sb }) => A / (PI * sb),
    rows: ({ sa, sb }) => {
      const k = ((sa - sb) / (sa + sb)) ** 2;
      return [area('A = π·a·b', PI * sa * sb), len('perimeter', 'P ≈ π·(a + b)·(1 + 3k ÷ (10 + √(4 − 3k))), k = ((a − b) ÷ (a + b))²', PI * (sa + sb) * (1 + (3 * k) / (10 + sqrt(4 - 3 * k))))];
    },
  },
  {
    id: 'polygon', solid: false, dims: ['n', 'l'], defaults: ['6', '4'], main: 'l', inverseFormula: 'l = √(4·A·tan(π ÷ n) ÷ n)', inverse: (A, { n }) => sqrt((4 * A * tan(PI / n)) / n),
    rows: ({ n, l }) => [
      area('A = n·l² ÷ (4·tan(π ÷ n))', (n * l * l) / (4 * tan(PI / n))),
      len('perimeter', 'P = n·l', n * l),
      len('apothem', 'a = l ÷ (2·tan(π ÷ n))', l / (2 * tan(PI / n))),
      len('circumradius', 'R = l ÷ (2·sin(π ÷ n))', l / (2 * sin(PI / n))),
    ],
  },
  {
    id: 'cube', solid: true, dims: ['l'], defaults: ['3'], main: 'l', inverseFormula: 'l = ∛V', inverse: (V) => cbrt(V),
    rows: ({ l }) => [vol('V = l³', l ** 3), area('S = 6·l²', 6 * l * l, 'surface'), len('diagonal', 'd = l·√3', l * sqrt(3))],
  },
  {
    id: 'box', solid: true, dims: ['a', 'b', 'c'], defaults: ['5', '4', '3'], main: 'a', inverseFormula: 'a = V ÷ (b·c)', inverse: (V, { b, c }) => V / (b * c),
    rows: ({ a, b, c }) => [vol('V = a·b·c', a * b * c), area('S = 2·(a·b + a·c + b·c)', 2 * (a * b + a * c + b * c), 'surface'), len('diagonal', 'd = √(a² + b² + c²)', hypot(a, b, c))],
  },
  {
    id: 'cylinder', solid: true, dims: ['r', 'h'], defaults: ['3', '10'], main: 'r', inverseFormula: 'r = √(V ÷ (π·h))', inverse: (V, { h }) => sqrt(V / (PI * h)),
    rows: ({ r, h }) => [vol('V = π·r²·h', PI * r * r * h), area('Sl = 2·π·r·h', 2 * PI * r * h, 'lateral'), area('S = 2·π·r·(r + h)', 2 * PI * r * (r + h), 'surface')],
  },
  {
    id: 'cone', solid: true, dims: ['r', 'h'], defaults: ['3', '4'], main: 'r', inverseFormula: 'r = √(3·V ÷ (π·h))', inverse: (V, { h }) => sqrt((3 * V) / (PI * h)),
    rows: ({ r, h }) => {
      const g = hypot(r, h);
      return [vol('V = π·r²·h ÷ 3', (PI * r * r * h) / 3), len('slant', 'g = √(r² + h²)', g), area('Sl = π·r·g', PI * r * g, 'lateral'), area('S = π·r·(r + g)', PI * r * (r + g), 'surface')];
    },
  },
  {
    id: 'sphere', solid: true, dims: ['r'], defaults: ['5'], main: 'r', inverseFormula: 'r = ∛(3·V ÷ (4·π))', inverse: (V) => cbrt((3 * V) / (4 * PI)),
    rows: ({ r }) => [vol('V = 4·π·r³ ÷ 3', (4 * PI * r ** 3) / 3), area('S = 4·π·r²', 4 * PI * r * r, 'surface'), len('diameter', 'd = 2·r', 2 * r)],
  },
  {
    id: 'pyramid', solid: true, dims: ['l', 'h'], defaults: ['6', '4'], main: 'l', inverseFormula: 'l = √(3·V ÷ h)', inverse: (V, { h }) => sqrt((3 * V) / h),
    rows: ({ l, h }) => {
      const ap = hypot(h, l / 2);
      return [vol('V = l²·h ÷ 3', (l * l * h) / 3), len('apothem', 'a = √(h² + (l ÷ 2)²)', ap), area('Sl = 2·l·a', 2 * l * ap, 'lateral'), area('S = l² + Sl', l * l + 2 * l * ap, 'surface')];
    },
  },
  {
    id: 'torus', solid: true, dims: ['R', 'r'], defaults: ['5', '2'], main: 'R', inverseFormula: 'R = V ÷ (2·π²·r²)', inverse: (V, { r }) => V / (2 * PI * PI * r * r),
    check: ({ R, r }) => (r > R ? 'torus' : null),
    rows: ({ R, r }) => [vol('V = 2·π²·R·r²', 2 * PI * PI * R * r * r), area('S = 4·π²·R·r', 4 * PI * PI * R * r, 'surface')],
  },
];

export const SHAPE_IDS: readonly ShapeId[] = SHAPES.map((s) => s.id);

export function shapeById(id: ShapeId): Shape {
  return SHAPES.find((s) => s.id === id) ?? SHAPES[0];
}

export interface Problem {
  error: GeoError;
  /** Campo interessato, se l'errore riguarda un campo solo. */
  dim?: DimKey;
}

function checkDim(dim: DimKey, v: number): GeoError | null {
  if (dim === 'n') return Number.isInteger(v) && v >= 3 && v <= MAX_SIDES ? null : 'sides';
  if (!(v > 0)) return 'positive';
  if (dim === 'angle') return v <= 360 ? null : 'angle';
  return v <= MAX_DIM ? null : 'tooBig';
}

/** Controlla i valori (null = vuoto o non numerico) delle dimensioni richieste, escludendo eventualmente una. */
function validate(shape: Shape, values: Dims | Partial<Record<DimKey, number | null>>, skip?: DimKey): Problem | null {
  for (const dim of shape.dims) {
    if (dim === skip) continue;
    const v = values[dim];
    if (v === null || v === undefined) return { error: 'missing', dim };
    const error = checkDim(dim, v);
    if (error) return { error, dim };
  }
  return null;
}

export function compute(shape: Shape, values: Partial<Record<DimKey, number | null>>): { ok: true; rows: Row[] } | ({ ok: false } & Problem) {
  const problem = validate(shape, values);
  if (problem) return { ok: false, ...problem };
  const d = values as D;
  const error = shape.check?.(d) ?? null;
  return error ? { ok: false, error } : { ok: true, rows: shape.rows(d) };
}

/** Dimensione principale a partire dall'area (o dal volume), con le altre dimensioni invariate. */
export function solveMain(shape: Shape, target: number | null, values: Partial<Record<DimKey, number | null>>): { ok: true; value: number } | ({ ok: false } & Problem) {
  if (target === null) return { ok: false, error: 'missing' };
  if (!(target > 0)) return { ok: false, error: 'positive' };
  const problem = validate(shape, values, shape.main);
  if (problem) return { ok: false, ...problem };
  const d = values as D;
  const value = shape.inverse(target, d);
  if (!(value > 0) || value > MAX_DIM) return { ok: false, error: 'noSolution' };
  const full = { ...d, [shape.main]: value };
  return shape.check?.(full) ? { ok: false, error: 'noSolution' } : { ok: true, value };
}
