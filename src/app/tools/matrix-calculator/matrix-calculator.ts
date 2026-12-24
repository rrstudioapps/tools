// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Algebra delle matrici con frazioni esatte (BigInt): nessun numero in virgola mobile. */

export interface Frac {
  n: bigint;
  /** Sempre positivo, frazione ridotta. */
  d: bigint;
}
export type Matrix = Frac[][];

export const MAX_SIZE = 6;
export const MAX_ENTRY_LENGTH = 30;
export const MAX_EXPONENT = 20;

export type MatrixErrorCode = 'empty' | 'entry' | 'ragged' | 'size' | 'sameSize' | 'mulSize' | 'square' | 'singular' | 'exponent';

export class MatrixError extends Error {
  constructor(
    readonly code: MatrixErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(code);
  }
}

function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export function frac(n: bigint, d = 1n): Frac {
  if (d === 0n) throw new RangeError('denominatore nullo');
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}

const ZERO = frac(0n);
const ONE = frac(1n);
export const add = (a: Frac, b: Frac): Frac => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Frac, b: Frac): Frac => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Frac, b: Frac): Frac => frac(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac): Frac => frac(a.n * b.d, a.d * b.n);

function decimalParts(text: string): Frac | null {
  const m = /^([+-]?)(\d*)(?:[.,](\d+))?$/.exec(text);
  if (!m || (m[2] === '' && m[3] === undefined)) return null;
  const dec = m[3] ?? '';
  const n = BigInt((m[2] || '0') + dec);
  return frac(m[1] === '-' ? -n : n, 10n ** BigInt(dec.length));
}

/** Un valore: intero, decimale (virgola o punto) o frazione «a/b». null se non valido. */
export function parseEntry(text: string): Frac | null {
  const t = text.replace(/−/g, '-');
  if (t.length > MAX_ENTRY_LENGTH) return null;
  const parts = t.split('/');
  if (parts.length > 2) return null;
  const num = decimalParts(parts[0]);
  if (!num || parts.length === 1) return num;
  const den = decimalParts(parts[1]);
  return den && den.n !== 0n ? div(num, den) : null;
}

/**
 * Una riga di testo per ogni riga della matrice. Valori separati da spazi, tabulazioni o punto e virgola;
 * la virgola separa solo in inglese (in italiano è il decimale, e conta come separatore solo se seguita da spazio).
 */
export function parseMatrix(text: string, lang: 'it' | 'en', name: string): Matrix {
  const separator = lang === 'it' ? /(?:,(?=\s|$)|[\s;])+/ : /[\s;,]+/;
  const lines = text
    .split('\n')
    .map((line) => line.split(separator).filter((x) => x !== ''))
    .filter((row) => row.length > 0);
  if (lines.length === 0) throw new MatrixError('empty', { m: name });
  const cols = lines[0].length;
  if (lines.length > MAX_SIZE || lines.some((r) => r.length > MAX_SIZE)) throw new MatrixError('size', { m: name });
  return lines.map((row, i) => {
    if (row.length !== cols) throw new MatrixError('ragged', { m: name, r: i + 1, got: row.length, want: cols });
    return row.map((x) => {
      const value = parseEntry(x);
      if (!value) throw new MatrixError('entry', { m: name, v: x.slice(0, 40) });
      return value;
    });
  });
}

/** Adatta il testo di un link scritto nell'altra lingua: cambiano solo le virgole. */
export function convertSeparators(text: string, from: 'it' | 'en', to: 'it' | 'en'): string {
  if (from === to) return text;
  return from === 'it' ? text.replace(/(\d),(?=\d)/g, '$1.') : text.replace(/,[ \t]*/g, ' ');
}

export function addMatrices(a: Matrix, b: Matrix, sign: 1 | -1 = 1): Matrix {
  if (a.length !== b.length || a[0].length !== b[0].length) throw new MatrixError('sameSize');
  return a.map((row, i) => row.map((x, j) => (sign === 1 ? add(x, b[i][j]) : sub(x, b[i][j]))));
}

export function multiply(a: Matrix, b: Matrix): Matrix {
  if (a[0].length !== b.length) throw new MatrixError('mulSize', { c: a[0].length, r: b.length });
  return a.map((row) => b[0].map((_, j) => row.reduce((s, x, k) => add(s, mul(x, b[k][j])), ZERO)));
}

export const transpose = (a: Matrix): Matrix => a[0].map((_, j) => a.map((row) => row[j]));

export const identity = (n: number): Matrix => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i === j ? ONE : ZERO)));

/** Operazione elementare sulle righe (indici da 1). */
export type RowStep =
  | { kind: 'swap'; a: number; b: number }
  | { kind: 'scale'; row: number; factor: Frac }
  | { kind: 'combine'; row: number; from: number; factor: Frac };

export interface Reduction {
  matrix: Matrix;
  rank: number;
  steps: RowStep[];
}

/** Riduzione a gradini ridotta (Gauss-Jordan); i pivot si cercano solo nelle prime `pivotCols` colonne. */
export function rref(input: Matrix, pivotCols = input[0].length): Reduction {
  const m = input.map((row) => [...row]);
  const steps: RowStep[] = [];
  let r = 0;
  for (let c = 0; c < pivotCols && r < m.length; c++) {
    const p = m.findIndex((row, i) => i >= r && row[c].n !== 0n);
    if (p < 0) continue;
    if (p !== r) {
      [m[p], m[r]] = [m[r], m[p]];
      steps.push({ kind: 'swap', a: r + 1, b: p + 1 });
    }
    const inv = div(ONE, m[r][c]);
    if (inv.n !== 1n || inv.d !== 1n) {
      m[r] = m[r].map((x) => mul(x, inv));
      steps.push({ kind: 'scale', row: r + 1, factor: inv });
    }
    for (let i = 0; i < m.length; i++) {
      const f = m[i][c];
      if (i === r || f.n === 0n) continue;
      m[i] = m[i].map((x, j) => sub(x, mul(f, m[r][j])));
      steps.push({ kind: 'combine', row: i + 1, from: r + 1, factor: f });
    }
    r++;
  }
  return { matrix: m, rank: r, steps };
}

export function determinant(a: Matrix): Frac {
  if (a.length !== a[0].length) throw new MatrixError('square');
  const m = a.map((row) => [...row]);
  let det = ONE;
  for (let c = 0; c < m.length; c++) {
    const p = m.findIndex((row, i) => i >= c && row[c].n !== 0n);
    if (p < 0) return ZERO;
    if (p !== c) {
      [m[p], m[c]] = [m[c], m[p]];
      det = frac(-det.n, det.d);
    }
    det = mul(det, m[c][c]);
    for (let i = c + 1; i < m.length; i++) {
      const f = div(m[i][c], m[c][c]);
      m[i] = m[i].map((x, j) => sub(x, mul(f, m[c][j])));
    }
  }
  return det;
}

/** Inversa con la riduzione di [A | I]. */
export function inverse(a: Matrix): { matrix: Matrix; steps: RowStep[] } {
  const n = a.length;
  if (n !== a[0].length) throw new MatrixError('square');
  const id = identity(n);
  const red = rref(
    a.map((row, i) => [...row, ...id[i]]),
    n,
  );
  if (red.rank < n) throw new MatrixError('singular');
  return { matrix: red.matrix.map((row) => row.slice(n)), steps: red.steps };
}

/** A^k con k intero; negativo = potenza dell'inversa. */
export function power(a: Matrix, k: number): Matrix {
  if (a.length !== a[0].length) throw new MatrixError('square');
  if (!Number.isInteger(k) || Math.abs(k) > MAX_EXPONENT) throw new MatrixError('exponent', { max: MAX_EXPONENT });
  const base = k < 0 ? inverse(a).matrix : a;
  let out = identity(a.length);
  for (let i = 0; i < Math.abs(k); i++) out = multiply(out, base);
  return out;
}

/** «-3/4», oppure decimale a 6 cifre con «≈» se arrotondato. */
export function formatFrac(x: Frac, mode: 'fraction' | 'decimal', lang: 'it' | 'en'): string {
  if (x.d === 1n) return String(x.n);
  if (mode === 'fraction') return `${x.n}/${x.d}`;
  const scale = 1_000_000n;
  const abs = x.n < 0n ? -x.n : x.n;
  const q = (abs * scale * 2n + x.d) / (2n * x.d);
  const exact = (abs * scale) % x.d === 0n;
  const dec = String(q % scale)
    .padStart(6, '0')
    .replace(/0+$/, '');
  const sign = x.n < 0n && q !== 0n ? '-' : '';
  return `${exact ? '' : '≈'}${sign}${q / scale}${dec ? (lang === 'it' ? ',' : '.') + dec : ''}`;
}
