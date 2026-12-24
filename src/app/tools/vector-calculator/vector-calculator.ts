// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Operazioni sui vettori in 2, 3 o n dimensioni (componenti lette come frazioni esatte, poi calcoli in virgola mobile). */
import { parseEntry } from '../matrix-calculator/matrix-calculator';
import { formatNumber } from '../../shared/decimal';

export type Lang = 'it' | 'en';
export type Vector = number[];

export const MIN_DIM = 2;
export const MAX_DIM = 10;
export const MAX_ABS = 1e12;
/** Sotto questa soglia relativa un risultato è rumore di arrotondamento e vale zero. */
const EPS = 1e-12;

export type VectorErrorCode = 'entry' | 'dim' | 'big' | 'mismatch' | 'empty';

export class VectorError extends Error {
  constructor(
    readonly code: VectorErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(code);
  }
}

/**
 * Testo → vettore. Componenti separate da spazi o punto e virgola; la virgola separa solo in inglese
 * (in italiano è il decimale, e separa solo se seguita da uno spazio). Parentesi ignorate. Testo vuoto: null.
 */
export function parseVector(text: string, lang: Lang, name: string): Vector | null {
  const separator = lang === 'it' ? /(?:,(?=\s|$)|[\s;])+/ : /[\s;,]+/;
  const parts = text
    .replace(/[()[\]{}⟨⟩<>]/g, ' ')
    .split(separator)
    .filter((x) => x !== '');
  if (parts.length === 0) return null;
  if (parts.length < MIN_DIM || parts.length > MAX_DIM) throw new VectorError('dim', { v: name });
  return parts.map((part) => {
    const f = parseEntry(part);
    if (!f) throw new VectorError('entry', { v: name, x: part.slice(0, 40) });
    const value = Number(f.n) / Number(f.d);
    if (!(Math.abs(value) <= MAX_ABS)) throw new VectorError('big', { v: name });
    return value;
  });
}

/** Somma di termini, azzerata se è solo il residuo di cancellazioni. */
function sumTerms(terms: number[]): number {
  const total = terms.reduce((s, t) => s + t, 0);
  const scale = terms.reduce((s, t) => s + Math.abs(t), 0);
  return Math.abs(total) <= EPS * scale ? 0 : total;
}

export const add = (a: Vector, b: Vector): Vector => a.map((x, i) => sumTerms([x, b[i]]));
export const subtract = (a: Vector, b: Vector): Vector => a.map((x, i) => sumTerms([x, -b[i]]));
export const norm = (a: Vector): number => Math.hypot(...a);
export const dot = (a: Vector, b: Vector): number => sumTerms(a.map((x, i) => x * b[i]));
/** Versore; null per il vettore nullo. */
export const unit = (a: Vector): Vector | null => {
  const n = norm(a);
  return n === 0 ? null : a.map((x) => x / n);
};

/** Prodotto vettoriale in 3D. */
export function cross(a: Vector, b: Vector): Vector {
  return [
    sumTerms([a[1] * b[2], -a[2] * b[1]]),
    sumTerms([a[2] * b[0], -a[0] * b[2]]),
    sumTerms([a[0] * b[1], -a[1] * b[0]]),
  ];
}

/** In 2D il prodotto vettoriale ha solo la componente z. */
export const cross2 = (a: Vector, b: Vector): number => sumTerms([a[0] * b[1], -a[1] * b[0]]);

/** Prodotto misto a·(b×c): volume con segno del parallelepipedo. */
export function triple(a: Vector, b: Vector, c: Vector): number {
  return sumTerms([
    a[0] * b[1] * c[2], -a[0] * b[2] * c[1],
    a[1] * b[2] * c[0], -a[1] * b[0] * c[2],
    a[2] * b[0] * c[1], -a[2] * b[1] * c[0],
  ]);
}

/** Angolo in radianti (0…π), formula di Kahan: precisa anche vicino a 0° e 180°. null se un vettore è nullo. */
export function angle(a: Vector, b: Vector): number | null {
  const u = unit(a);
  const v = unit(b);
  if (!u || !v) return null;
  return 2 * Math.atan2(Math.hypot(...u.map((x, i) => x - v[i])), Math.hypot(...u.map((x, i) => x + v[i])));
}

/** Proiezione di a su b: componente scalare e vettore. null se b è nullo. */
export function projection(a: Vector, b: Vector): { scalar: number; vector: Vector } | null {
  const u = unit(b);
  if (!u) return null;
  const scalar = dot(a, u);
  return { scalar, vector: u.map((x) => scalar * x) };
}

export type Relation = 'zero' | 'perpendicular' | 'parallel' | 'opposite' | 'none';

export function relation(a: Vector, b: Vector): Relation {
  const t = angle(a, b);
  if (t === null) return 'zero';
  if (Math.abs(t - Math.PI / 2) < 1e-9) return 'perpendicular';
  if (t < 1e-9) return 'parallel';
  if (Math.PI - t < 1e-9) return 'opposite';
  return 'none';
}

/** Numero senza separatore delle migliaia, così il risultato si può reincollare. */
export function formatValue(n: number, lang: Lang): string {
  const text = formatNumber(n, lang);
  // in notazione scientifica non c'è raggruppamento (e in inglese il punto è il decimale)
  return text.includes('e') ? text : text.split(lang === 'it' ? '.' : ',').join('');
}

export function formatVector(v: Vector, lang: Lang): string {
  return `(${v.map((x) => formatValue(x, lang)).join(lang === 'it' ? '; ' : ', ')})`;
}

export interface Parsed {
  a: Vector;
  b: Vector | null;
  c: Vector | null;
}

/** Legge i tre campi: A è obbligatorio, B e C facoltativi; tutti della stessa dimensione. */
export function parseInputs(texts: { a: string; b: string; c: string }, lang: Lang): Parsed {
  const a = parseVector(texts.a, lang, 'A');
  const b = parseVector(texts.b, lang, 'B');
  const c = parseVector(texts.c, lang, 'C');
  if (!a) throw new VectorError('empty');
  for (const [name, v] of [['B', b], ['C', c]] as const) {
    if (v && v.length !== a.length) throw new VectorError('mismatch', { v: name, got: v.length, want: a.length });
  }
  return { a, b, c };
}

export interface Arrow {
  name: string;
  kind: 'a' | 'b' | 'c' | 'sum';
  x: number;
  y: number;
  /** Tracciato SVG di asta e punta, dall'origine al centro del disegno. */
  path: string;
}

export const PLOT_SIZE = 320;

/** Frecce del disegno 2D, scalate sulla componente più grande. */
export function arrows(vectors: { name: string; kind: Arrow['kind']; v: Vector }[]): Arrow[] {
  const half = PLOT_SIZE / 2;
  const max = Math.max(...vectors.flatMap(({ v }) => v.map(Math.abs)), 0);
  if (max === 0) return [];
  const scale = (half - 30) / max;
  const r = (n: number) => Math.round(n * 100) / 100;
  return vectors
    .filter(({ v }) => v[0] !== 0 || v[1] !== 0)
    .map(({ name, kind, v }) => {
      const x = half + v[0] * scale;
      const y = half - v[1] * scale;
      const t = Math.atan2(y - half, x - half);
      const head = (side: number) => `${r(x - 10 * Math.cos(t + side))} ${r(y - 10 * Math.sin(t + side))}`;
      return {
        name,
        kind,
        x: r(x + 14 * Math.cos(t)),
        y: r(y + 14 * Math.sin(t)),
        path: `M${half} ${half}L${r(x)} ${r(y)}M${head(0.45)}L${r(x)} ${r(y)}L${head(-0.45)}`,
      };
    });
}
