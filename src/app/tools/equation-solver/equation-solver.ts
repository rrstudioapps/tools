// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Equazioni di 1°, 2° e 3° grado e sistemi lineari 2×2 / 3×3 con coefficienti razionali esatti (logica pura).
 * Le radici irrazionali del terzo grado si cercano per bisezione in virgola fissa su BigInt, quindi senza errori di
 * cancellazione.
 */
import { add, div, formatFrac, frac, gcd, mul, parseFraction, sub, type Frac } from '../fraction-calculator/fraction-calculator';

export type Kind = 'linear' | 'quadratic' | 'cubic' | 'sys2' | 'sys3';
export const COEFFICIENTS: Record<Kind, number> = { linear: 2, quadratic: 3, cubic: 4, sys2: 6, sys3: 12 };
export const VARS = ['x', 'y', 'z'] as const;
export const MAX_COEFF_LENGTH = 40;
/** Numeratore e denominatore di un coefficiente non superano questo valore: tiene finiti i calcoli approssimati. */
const MAX_MAGNITUDE = 10n ** 12n;

export type CoeffError = 'syntax' | 'zeroDen' | 'tooBig';
export type ReadResult =
  | { ok: true; values: Frac[]; empty: boolean }
  | { ok: false; error: CoeffError; index: number };

/** Legge i coefficienti; un campo vuoto vale zero. */
export function readCoefficients(texts: readonly string[], count: number): ReadResult {
  const values: Frac[] = [];
  let empty = true;
  for (let index = 0; index < count; index++) {
    const text = texts[index] ?? '';
    if (text.trim() === '') {
      values.push(frac(0n));
      continue;
    }
    empty = false;
    if (text.length > MAX_COEFF_LENGTH) return { ok: false, error: 'tooBig', index };
    const p = parseFraction(text);
    if (!p.ok) return { ok: false, error: p.error === 'zeroDen' ? 'zeroDen' : 'syntax', index };
    const { n, d } = p.value;
    if ((n < 0n ? -n : n) > MAX_MAGNITUDE || d > MAX_MAGNITUDE) return { ok: false, error: 'tooBig', index };
    values.push(p.value);
  }
  return { ok: true, values, empty };
}

export interface Root {
  re: number;
  im: number;
  /** Forma esatta (frazione o radicale), null se la radice è solo approssimata. */
  exact: string | null;
  multiplicity: number;
}

export interface Step {
  key: 'degree' | 'linear' | 'integer' | 'delta' | 'formula' | 'rational' | 'ruffini' | 'noRational' | 'cubicDelta';
  math: string;
}

export interface PolySolution {
  status: 'roots' | 'none' | 'all';
  roots: Root[];
  steps: Step[];
  /** Grado effettivo (i primi coefficienti nulli lo abbassano). */
  degree: number;
}

const ZERO = frac(0n);
const abs = (n: bigint): bigint => (n < 0n ? -n : n);
const neg = (f: Frac): Frac => ({ n: -f.n, d: f.d });
const paren = (f: Frac): string => (f.n < 0n || f.d !== 1n ? `(${formatFrac(f)})` : formatFrac(f));

/** n/d come numero, anche quando i due BigInt superano il campo dei double. */
export function ratio(n: bigint, d: bigint): number {
  const bits = Math.max(abs(n).toString(2).length, abs(d).toString(2).length);
  const shift = BigInt(Math.max(0, bits - 1000));
  const nn = n >> shift;
  const dd = d >> shift;
  if (dd !== 0n && nn !== 0n) return Number(nn) / Number(dd);
  return n === 0n ? 0 : Number(n) / Number(d);
}

export function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

/** n = k²·m: estrae i fattori quadrati (divisione di prova fino a 10⁵, poi controllo del quadrato perfetto). */
export function squareFactor(n: bigint): { k: bigint; m: bigint } {
  let k = 1n;
  let m = n;
  for (let p = 2n; p <= 100_000n && p * p <= m; p++) {
    while (m % (p * p) === 0n) {
      m /= p * p;
      k *= p;
    }
  }
  const r = isqrt(m);
  if (m > 1n && r * r === m) return { k: k * r, m: 1n };
  return { k, m };
}

/** Testo del polinomio, per esempio «2x² - 3x + 1». */
export function polynomialText(coeffs: readonly Frac[]): string {
  const degree = coeffs.length - 1;
  let out = '';
  coeffs.forEach((c, i) => {
    if (c.n === 0n) return;
    const power = degree - i;
    const v = power === 0 ? '' : power === 1 ? 'x' : power === 2 ? 'x²' : 'x³';
    const size = { n: abs(c.n), d: c.d };
    const number = v && size.n === 1n && size.d === 1n ? '' : v && size.d !== 1n ? `(${formatFrac(size)})` : formatFrac(size);
    out += out === '' ? (c.n < 0n ? '-' : '') : c.n < 0n ? ' - ' : ' + ';
    out += number + v;
  });
  return out || '0';
}

/** Coefficienti interi primi fra loro, con il primo positivo: stesse radici. */
function toIntegers(coeffs: readonly Frac[]): bigint[] {
  const den = coeffs.reduce((l, c) => (l / gcd(l, c.d)) * c.d, 1n);
  let ints = coeffs.map((c) => c.n * (den / c.d));
  const g = ints.reduce((a, b) => gcd(a, b), 0n) || 1n;
  const sign = ints[0] < 0n ? -1n : 1n;
  ints = ints.map((c) => (c / g) * sign);
  return ints;
}

const exactRoot = (f: Frac, multiplicity = 1): Root => ({ re: ratio(f.n, f.d), im: 0, exact: formatFrac(f), multiplicity });

/** Scrive (p ± k√m·i)/q già ridotto. */
function surd(p: bigint, sign: '+' | '-', k: bigint, m: bigint, imaginary: boolean, q: bigint): string {
  // la i sta davanti al radicale: «√3i» si leggerebbe come radice di 3i
  const radical = `${k === 1n && (m !== 1n || imaginary) ? '' : k}${imaginary ? 'i' : ''}${m === 1n ? '' : `√${m}`}`;
  const top = p === 0n ? `${sign === '-' ? '-' : ''}${radical}` : `${p} ${sign} ${radical}`;
  if (q === 1n) return top;
  return p === 0n ? `${top}/${q}` : `(${top})/${q}`;
}

function solveQuadratic(coeffs: readonly Frac[], steps: Step[]): Root[] {
  const [a, b, c] = toIntegers(coeffs);
  if (coeffs.some((x, i) => x.d !== 1n || x.n !== [a, b, c][i])) {
    steps.push({ key: 'integer', math: `${polynomialText([a, b, c].map((n) => frac(n)))} = 0` });
  }
  const delta = b * b - 4n * a * c;
  steps.push({ key: 'delta', math: `Δ = b² - 4ac = ${paren(frac(b))}² - 4·${a}·${paren(frac(c))} = ${delta}` });
  steps.push({ key: 'formula', math: 'x = (-b ± √Δ) / 2a' });
  const q = 2n * a;
  if (delta === 0n) return [exactRoot(frac(-b, q), 2)];
  const { k, m } = squareFactor(abs(delta));
  if (delta > 0n && m === 1n) {
    const roots = [frac(-b - k, q), frac(-b + k, q)];
    return roots.map((r) => exactRoot(r));
  }
  const g = gcd(gcd(b, k), q);
  const [p, kk, qq] = [-b / g, k / g, q / g];
  if (delta < 0n) {
    const re = ratio(-b, q);
    const im = Math.sqrt(ratio(-delta, q * q));
    return (['-', '+'] as const).map((s) => ({ re, im: s === '-' ? -im : im, exact: surd(p, s, kk, m, true, qq), multiplicity: 1 }));
  }
  // formula stabile: la radice piccola si ricava dal prodotto c/a, senza sottrarre numeri quasi uguali
  const root = Math.sqrt(ratio(delta, 1n));
  const big = -(ratio(b, 1n) + (b < 0n ? -root : root)) / 2;
  const first = big / ratio(a, 1n);
  const second = ratio(c, 1n) / big;
  const [low, high] = first < second ? [first, second] : [second, first];
  return [
    { re: low, im: 0, exact: surd(p, '-', kk, m, false, qq), multiplicity: 1 },
    { re: high, im: 0, exact: surd(p, '+', kk, m, false, qq), multiplicity: 1 },
  ];
}

/** Bit dopo la virgola nella bisezione: bastano a separare radici distinte di coefficienti entro i limiti. */
const SCALE = 1n << 600n;

/** Radici reali (in unità di 1/SCALE) e punti critici di y³ + B·y² + C·y + D, a coefficienti interi. */
function realRoots(B: bigint, C: bigint, D: bigint): { roots: bigint[]; critical: bigint[] } {
  const g = (y: bigint): bigint => y * y * y + B * SCALE * y * y + C * SCALE * SCALE * y + D * SCALE * SCALE * SCALE;
  const bound = (1n + [B, C, D].reduce((m, v) => (abs(v) > m ? abs(v) : m), 0n)) * SCALE;
  const disc = B * B - 3n * C;
  const critical: bigint[] = [];
  if (disc >= 0n) {
    const s = isqrt(disc * SCALE * SCALE);
    critical.push((-B * SCALE - s) / 3n, (-B * SCALE + s) / 3n);
  }
  const edges = [-bound, ...critical, bound];
  const roots: bigint[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    let lo = edges[i];
    let hi = edges[i + 1];
    const gl = g(lo);
    const gh = g(hi);
    if (gl === 0n || gh === 0n) {
      roots.push(gl === 0n ? lo : hi);
      continue;
    }
    if (gl < 0n === gh < 0n) continue;
    while (hi - lo > 1n) {
      const mid = (lo + hi) >> 1n;
      const gm = g(mid);
      if (gm === 0n) {
        lo = hi = mid;
      } else if (gm < 0n === gl < 0n) lo = mid;
      else hi = mid;
    }
    roots.push(lo);
  }
  return { roots: [...new Set(roots)], critical };
}

function solveCubic(coeffs: readonly Frac[], steps: Step[]): Root[] {
  const [a, b, c, d] = toIntegers(coeffs);
  if (coeffs.some((x, i) => x.d !== 1n || x.n !== [a, b, c, d][i])) {
    steps.push({ key: 'integer', math: `${polynomialText([a, b, c, d].map((n) => frac(n)))} = 0` });
  }
  // y = a·x rende monico il polinomio: le radici razionali in x diventano radici intere in y
  const [B, C, D] = [b, a * c, a * a * d];
  const g = (y: bigint): bigint => y * y * y + B * y * y + C * y + D;
  const { roots, critical } = realRoots(B, C, D);
  const integer = [...roots, ...critical].flatMap((k) => [k / SCALE - 1n, k / SCALE, k / SCALE + 1n]).find((y) => g(y) === 0n);

  if (integer !== undefined) {
    const r = frac(integer, a);
    steps.push({ key: 'rational', math: `x = ${formatFrac(r)}` });
    const q1 = add(frac(b), mul(frac(a), r));
    const q2 = add(frac(c), mul(q1, r));
    const quotient = [frac(a), q1, q2];
    const factor = r.n === 0n ? 'x' : r.n < 0n ? `(x + ${formatFrac(neg(r))})` : `(x - ${formatFrac(r)})`;
    steps.push({ key: 'ruffini', math: `${factor}·(${polynomialText(quotient)}) = 0` });
    const all = [exactRoot(r)];
    for (const root of solveQuadratic(quotient, steps)) {
      const same = all.find((x) => x.exact === root.exact);
      if (same) same.multiplicity += root.multiplicity;
      else all.push(root);
    }
    return sortRoots(all);
  }

  const delta = 18n * a * b * c * d - 4n * b ** 3n * d + b * b * c * c - 4n * a * c ** 3n - 27n * a * a * d * d;
  steps.push({ key: 'noRational', math: '' });
  steps.push({ key: 'cubicDelta', math: `Δ = 18abcd - 4b³d + b²c² - 4ac³ - 27a²d² = ${delta}` });
  const den = SCALE * a;
  const real: Root[] = roots.map((k) => ({ re: ratio(k, den), im: 0, exact: null, multiplicity: 1 }));
  if (delta < 0n) {
    // le altre due radici sono coniugate: somma -B - y1, prodotto -D / y1
    const y1 = roots[0];
    const re = (-B * SCALE - y1) / 2n;
    const norm = (-D * SCALE * SCALE * SCALE) / y1;
    const im = isqrt(norm - re * re);
    const size = Math.abs(ratio(im, den));
    real.push({ re: ratio(re, den), im: -size, exact: null, multiplicity: 1 }, { re: ratio(re, den), im: size, exact: null, multiplicity: 1 });
  }
  return sortRoots(real);
}

/** Prima le radici reali in ordine crescente, poi le complesse coniugate. */
function sortRoots(roots: Root[]): Root[] {
  return roots.sort((x, y) => Number(x.im !== 0) - Number(y.im !== 0) || x.re - y.re || x.im - y.im);
}

/** Risolve il polinomio dato dai coefficienti, dal grado più alto al termine noto. */
export function solvePolynomial(coeffs: readonly Frac[]): PolySolution {
  const first = coeffs.findIndex((c) => c.n !== 0n);
  const used = first < 0 ? [ZERO] : coeffs.slice(first);
  const degree = used.length - 1;
  const steps: Step[] = [];
  if (degree === 0) return { status: used[0].n === 0n ? 'all' : 'none', roots: [], steps, degree };
  if (degree < coeffs.length - 1) steps.push({ key: 'degree', math: `${polynomialText(used)} = 0` });
  let roots: Root[];
  if (degree === 1) {
    const x = div(neg(used[1]), used[0]);
    steps.push({ key: 'linear', math: `x = -b/a = ${paren(neg(used[1]))} / ${paren(used[0])} = ${formatFrac(x)}` });
    roots = [exactRoot(x)];
  } else roots = degree === 2 ? solveQuadratic(used, steps) : solveCubic(used, steps);
  return { status: 'roots', roots, steps, degree };
}

export interface RowStep {
  /** Operazione sulle righe, per esempio «R2 ← R2 - 3·R1». */
  op: string;
  /** Matrice completa dopo l'operazione, già in testo. */
  rows: string[][];
}

export interface SystemSolution {
  status: 'unique' | 'none' | 'infinite';
  steps: RowStep[];
  /** Una riga per incognita determinata (o espressa tramite quelle libere). */
  solution: { name: string; text: string; value: number | null }[];
  free: string[];
}

/** Gauss-Jordan con frazioni esatte sulla matrice completa n×(n+1), data riga per riga. */
export function solveSystem(values: readonly Frac[], n: 2 | 3): SystemSolution {
  const m = Array.from({ length: n }, (_, i) => values.slice(i * (n + 1), (i + 1) * (n + 1)));
  const steps: RowStep[] = [];
  const record = (op: string): void => {
    steps.push({ op, rows: m.map((row) => row.map(formatFrac)) });
  };
  const pivots: number[] = [];
  let row = 0;
  for (let col = 0; col < n && row < n; col++) {
    const found = m.findIndex((r, i) => i >= row && r[col].n !== 0n);
    if (found < 0) continue;
    if (found !== row) {
      [m[row], m[found]] = [m[found], m[row]];
      record(`R${row + 1} ↔ R${found + 1}`);
    }
    const pivot = m[row][col];
    if (pivot.n !== 1n || pivot.d !== 1n) {
      m[row] = m[row].map((v) => div(v, pivot));
      record(`R${row + 1} ← R${row + 1} ÷ ${paren(pivot)}`);
    }
    for (let i = 0; i < n; i++) {
      const f = m[i][col];
      if (i === row || f.n === 0n) continue;
      m[i] = m[i].map((v, j) => sub(v, mul(f, m[row][j])));
      const size = { n: abs(f.n), d: f.d };
      const times = size.n === 1n && size.d === 1n ? '' : `${paren(size)}·`;
      record(`R${i + 1} ← R${i + 1} ${f.n < 0n ? '+' : '-'} ${times}R${row + 1}`);
    }
    pivots.push(col);
    row++;
  }
  if (m.slice(row).some((r) => r[n].n !== 0n)) return { status: 'none', steps, solution: [], free: [] };
  const freeCols = [...Array(n).keys()].filter((c) => !pivots.includes(c));
  const free = freeCols.map((c) => VARS[c] as string);
  const solution = pivots.map((col, i) => {
    const terms = freeCols.filter((c) => m[i][c].n !== 0n);
    const constant = m[i][n];
    let text = constant.n !== 0n || terms.length === 0 ? formatFrac(constant) : '';
    for (const c of terms) {
      const k = neg(m[i][c]);
      const size = { n: abs(k.n), d: k.d };
      const number = size.n === 1n && size.d === 1n ? '' : size.d === 1n ? `${size.n}` : `(${formatFrac(size)})`;
      text += text === '' ? (k.n < 0n ? '-' : '') : k.n < 0n ? ' - ' : ' + ';
      text += number + VARS[c];
    }
    return { name: VARS[col] as string, text, value: terms.length === 0 ? ratio(constant.n, constant.d) : null };
  });
  return { status: free.length ? 'infinite' : 'unique', steps, solution, free };
}
