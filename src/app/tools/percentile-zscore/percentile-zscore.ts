// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Distribuzione normale e t di Student: probabilità, quantili, valori critici, intervalli e geometria della curva. */
import { formatNumber } from '../../shared/decimal';

export type Dist = 'normal' | 't';
export type Mode = 'value' | 'percentile' | 'between' | 'critical' | 'ci';
export type Tail = 'two' | 'left' | 'right';
export type Field = 'mean' | 'sd' | 'df' | 'x' | 't' | 'p' | 'a' | 'b' | 'ta' | 'tb' | 'alpha' | 'n' | 'level';

export const MAX_DF = 1e6;
/** Sotto questa probabilità (e oltre questi numeri) i risultati non sarebbero affidabili. */
const MIN_PROB = 1e-12;
const MAX_ABS = 1e15;

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012,
  9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** Logaritmo della funzione gamma (Lanczos, g = 7), per argomenti positivi. */
export function lnGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  const x = z - 1;
  let a = 0.99999999999980993;
  LANCZOS.forEach((c, i) => (a += c / (x + i + 1)));
  const t = x + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

const TINY = 1e-300;
const guard = (v: number) => (Math.abs(v) < TINY ? TINY : v);

/** erfc(x) per x ≥ 0: serie per x piccoli, frazione continua per le code (errore relativo basso anche lontano). */
function erfc(x: number): number {
  const s = x * x;
  if (x === 0) return 1;
  if (x > 40) return 0;
  const front = Math.exp(-s + 0.5 * Math.log(s) - lnGamma(0.5));
  if (s < 1.5) {
    let term = 2;
    let sum = 2;
    for (let n = 1; n < 500 && term > sum * 1e-17; n++) {
      term *= s / (0.5 + n);
      sum += term;
    }
    return 1 - front * sum;
  }
  let b = s + 0.5;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - 0.5);
    b += 2;
    d = 1 / guard(an * d + b);
    c = guard(b + an / c);
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-16) break;
  }
  return front * h;
}

function betaFraction(a: number, b: number, x: number): number {
  let c = 1;
  let d = 1 / guard(1 - ((a + b) * x) / (a + 1));
  let h = d;
  for (let m = 1; m < 2000; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 / guard(1 + aa * d);
    c = guard(1 + aa / c);
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 / guard(1 + aa * d);
    c = guard(1 + aa / c);
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return h;
}

/** Beta incompleta regolarizzata I_x(a, b); `y` = 1 − x passato a parte per non perdere cifre. */
function incompleteBeta(a: number, b: number, x: number, y: number): number {
  if (x <= 0) return 0;
  if (y <= 0) return 1;
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(y));
  return x < (a + 1) / (a + b + 2) ? (front * betaFraction(a, b, x)) / a : 1 - (front * betaFraction(b, a, y)) / b;
}

/** P(X > x) della variabile standardizzata (z oppure t con `df` gradi di libertà). */
export function upperTail(x: number, dist: Dist, df = 1): number {
  if (x < 0) return 1 - upperTail(-x, dist, df);
  if (dist === 'normal') return erfc(x / Math.SQRT2) / 2;
  const s = x * x;
  if (s === Infinity) return 0;
  return incompleteBeta(df / 2, 0.5, df / (df + s), s / (df + s)) / 2;
}

export const cdf = (x: number, dist: Dist, df = 1): number => upperTail(-x, dist, df);

/** Il valore x ≥ 0 con P(X > x) = q, per 0 < q ≤ 0,5 (bisezione). */
function fromUpper(q: number, dist: Dist, df: number): number {
  if (q >= 0.5) return 0;
  let lo = 0;
  let hi = 1;
  while (upperTail(hi, dist, df) > q && hi < 1e300) {
    lo = hi;
    hi *= 2;
  }
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) break;
    if (upperTail(mid, dist, df) > q) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Quantile: il valore con P(X ≤ x) = p, per 0 < p < 1. */
export function quantile(p: number, dist: Dist, df = 1): number {
  return p < 0.5 ? -fromUpper(p, dist, df) : fromUpper(1 - p, dist, df);
}

export function density(x: number, dist: Dist, df = 1): number {
  if (dist === 'normal') return Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
  return Math.exp(lnGamma((df + 1) / 2) - lnGamma(df / 2) - ((df + 1) / 2) * Math.log1p((x * x) / df)) / Math.sqrt(df * Math.PI);
}

export type Values = Partial<Record<Field, number | null>>;

export interface Row {
  key: string;
  value: number;
  /** Probabilità: la pagina la mostra anche in percentuale. */
  prob?: boolean;
}

export interface Solution {
  rows: Row[];
  /** Aree da colorare, in unità standardizzate. */
  areas: [number, number][];
  /** Dall'unità standardizzata all'unità dell'asse: centro + k · scala. */
  center: number;
  scale: number;
  df: number;
}

export type Outcome = { ok: true; solution: Solution } | { ok: false; field: Field; error: 'number' | 'positive' | 'df' | 'range01' | 'percent' | 'n' | 'order' };

/** Campi richiesti, nell'ordine in cui compaiono. */
export function fieldsFor(mode: Mode, dist: Dist): Field[] {
  if (mode === 'ci') return ['mean', 'sd', 'n', 'level'];
  if (mode === 'critical') return dist === 't' ? ['df', 'alpha'] : ['alpha'];
  // con la t i valori sono statistiche t, con campi (e predefiniti) propri
  const t = dist === 't';
  const base: Field[] = t ? ['df'] : ['mean', 'sd'];
  if (mode === 'percentile') return [...base, 'p'];
  if (mode === 'value') return [...base, t ? 't' : 'x'];
  return t ? [...base, 'ta', 'tb'] : [...base, 'a', 'b'];
}

export function solve(mode: Mode, dist: Dist, tail: Tail, values: Values): Outcome {
  const v = {} as Record<Field, number>;
  for (const field of fieldsFor(mode, dist)) {
    const n = values[field];
    if (n === null || n === undefined || !(Math.abs(n) <= MAX_ABS)) return { ok: false, field, error: 'number' };
    if (field === 'sd' && n <= 0) return { ok: false, field, error: 'positive' };
    if (field === 'df' && (n < 1 || n > MAX_DF)) return { ok: false, field, error: 'df' };
    if (field === 'alpha' && (n < MIN_PROB || n > 1 - MIN_PROB)) return { ok: false, field, error: 'range01' };
    if ((field === 'p' || field === 'level') && (n < 100 * MIN_PROB || n > 100 * (1 - MIN_PROB))) return { ok: false, field, error: 'percent' };
    if (field === 'n' && (!Number.isInteger(n) || n < (dist === 't' ? 2 : 1) || n > MAX_DF)) return { ok: false, field, error: 'n' };
    v[field] = n;
  }

  const df = dist === 't' ? (mode === 'ci' ? v.n - 1 : v.df) : 1;
  // con la t fuori dall'intervallo di confidenza si lavora direttamente sulla statistica t
  const center = dist === 'normal' && mode !== 'critical' ? v.mean : 0;
  const scale = dist === 'normal' && mode !== 'critical' ? v.sd : 1;
  const std = (x: number) => (x - center) / scale;
  const zKey = dist === 't' ? 't' : 'z';
  const done = (rows: Row[], areas: [number, number][], c = center, s = scale): Outcome => ({
    ok: true,
    solution: { rows, areas, center: c, scale: s, df },
  });
  const sides = (z: number): Row[] => [
    { key: 'below', value: cdf(z, dist, df), prob: true },
    { key: 'above', value: upperTail(z, dist, df), prob: true },
    { key: 'two', value: 2 * upperTail(Math.abs(z), dist, df), prob: true },
  ];

  switch (mode) {
    case 'value': {
      const z = dist === 't' ? v.t : std(v.x);
      return done([{ key: zKey, value: z }, { key: 'percentile', value: 100 * cdf(z, dist, df) }, ...sides(z)], [[-Infinity, z]]);
    }
    case 'percentile': {
      const z = quantile(v.p / 100, dist, df);
      const rows: Row[] = [{ key: zKey, value: z }];
      if (dist === 'normal') rows.unshift({ key: 'x', value: center + z * scale });
      return done(rows, [[-Infinity, z]]);
    }
    case 'between': {
      const [from, to] = dist === 't' ? [v.ta, v.tb] : [v.a, v.b];
      if (from > to) return { ok: false, field: dist === 't' ? 'tb' : 'b', error: 'order' };
      const za = std(from);
      const zb = std(to);
      // sulle code si sottraggono le probabilità piccole, per non perdere cifre
      const between = za > 0 ? upperTail(za, dist, df) - upperTail(zb, dist, df) : cdf(zb, dist, df) - cdf(za, dist, df);
      const rows: Row[] = [
        { key: 'between', value: between, prob: true },
        { key: 'outside', value: cdf(za, dist, df) + upperTail(zb, dist, df), prob: true },
      ];
      if (dist === 'normal') rows.push({ key: 'za', value: za }, { key: 'zb', value: zb });
      return done(rows, [[za, zb]]);
    }
    case 'critical': {
      if (tail === 'two') {
        const c = fromUpper(v.alpha / 2, dist, df);
        return done([{ key: 'critical.two', value: c }], [[-Infinity, -c], [c, Infinity]]);
      }
      const c = quantile(v.alpha, dist, df);
      const value = tail === 'left' ? c : -c;
      return done([{ key: 'critical', value }], [tail === 'left' ? [-Infinity, value] : [value, Infinity]]);
    }
    case 'ci': {
      const se = v.sd / Math.sqrt(v.n);
      const c = fromUpper((1 - v.level / 100) / 2, dist, df);
      const rows: Row[] = [
        { key: 'low', value: v.mean - c * se },
        { key: 'high', value: v.mean + c * se },
        { key: 'margin', value: c * se },
        { key: 'se', value: se },
        { key: 'critical.two', value: c },
      ];
      return done(rows, [[-c, c]], v.mean, se);
    }
  }
}

/** Numero per la pagina: notazione esponenziale per i valori piccolissimi, altrimenti fino a `digits` decimali. */
export function show(n: number, lang: 'it' | 'en', digits = 6): string {
  if (n !== 0 && Math.abs(n) < 1e-4) {
    const s = n.toExponential(4).replace(/\.?0+e/, 'e');
    return lang === 'it' ? s.replace('.', ',') : s;
  }
  return formatNumber(n, lang, digits);
}

export const PLOT_W = 600;
export const PLOT_H = 220;
const BASE = PLOT_H - 24;
const TOP = 10;
const STEPS = 240;

export interface Curve {
  line: string;
  areas: string[];
  ticks: { pos: number; value: number }[];
}

/** Percorsi SVG della densità con le aree richieste; l'asse va da −4 a 4 (−6 a 6 per la t con pochi gradi di libertà). */
export function curve(dist: Dist, solution: Solution): Curve {
  const { df, areas, center, scale } = solution;
  const half = dist === 't' && df < 10 ? 6 : 4;
  const peak = density(0, dist, df);
  const px = (k: number) => ((k + half) / (2 * half)) * PLOT_W;
  const point = (k: number) => `${px(k).toFixed(2)} ${(BASE - (density(k, dist, df) / peak) * (BASE - TOP)).toFixed(2)}`;
  const points = (from: number, to: number) => {
    const n = Math.max(2, Math.ceil(((to - from) / (2 * half)) * STEPS));
    return Array.from({ length: n + 1 }, (_, i) => point(from + ((to - from) * i) / n)).join(' L');
  };
  const shaded = areas.flatMap(([from, to]) => {
    const a = Math.max(-half, from);
    const b = Math.min(half, to);
    return a < b ? [`M${px(a).toFixed(2)} ${BASE} L${points(a, b)} L${px(b).toFixed(2)} ${BASE} Z`] : [];
  });
  const step = half > 4 ? 2 : 1;
  const ticks = [];
  for (let k = -half + step; k < half; k += step) ticks.push({ pos: px(k), value: center + k * scale });
  return { line: `M${points(-half, half)}`, areas: shaded, ticks };
}
