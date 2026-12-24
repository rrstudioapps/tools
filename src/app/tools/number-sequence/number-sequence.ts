// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Riconoscimento e generazione di successioni con frazioni esatte su BigInt. */
import { add, div, frac, mul, parseEntry, sub, type Frac } from '../matrix-calculator/matrix-calculator';

export type Kind = 'arithmetic' | 'geometric' | 'fibonacci' | 'squares' | 'triangular' | 'primes';
export const KINDS: readonly Kind[] = ['arithmetic', 'geometric', 'fibonacci', 'squares', 'triangular', 'primes'];

export const MIN_TERMS = 3;
export const MAX_TERMS = 100;
/** Termini elencati dal generatore. */
export const LISTED = 20;
/** Primo milione abbondante: il 100000° primo è 1299709. */
const SIEVE_LIMIT = 1_299_709;
export const MAX_N: Record<Kind, bigint> = {
  arithmetic: 1_000_000_000_000_000_000n,
  geometric: 10_000n,
  fibonacci: 10_000n,
  squares: 1_000_000_000_000_000_000n,
  triangular: 1_000_000_000_000_000_000n,
  primes: 100_000n,
};
/** Cifre massime (stimate) di un termine geometrico. */
const MAX_DIGITS = 5000;

export type SequenceErrorCode = 'entry' | 'few' | 'many' | 'n' | 'param' | 'tooBig' | 'zero';

export class SequenceError extends Error {
  constructor(
    readonly code: SequenceErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(code);
  }
}

/** Parametri di una successione: `first` e `step` (differenza, ragione o secondo termine) dove servono. */
export interface Spec {
  kind: Kind;
  first: Frac;
  step: Frac;
}

const ONE = frac(1n);
const equal = (a: Frac, b: Frac): boolean => a.n === b.n && a.d === b.d;

let primeCache: number[] | null = null;
/** Primi fino a SIEVE_LIMIT, calcolati una volta sola (crivello di Eratostene). */
export function primes(): number[] {
  if (primeCache) return primeCache;
  const composite = new Uint8Array(SIEVE_LIMIT + 1);
  const out: number[] = [];
  for (let i = 2; i <= SIEVE_LIMIT; i++) {
    if (composite[i]) continue;
    out.push(i);
    for (let j = i * i; j <= SIEVE_LIMIT; j += i) composite[j] = 1;
  }
  return (primeCache = out);
}

/** Radice quadrata intera (Newton). */
export function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

function power(base: Frac, exp: bigint): Frac {
  // base ridotta: anche le potenze di numeratore e denominatore sono coprime
  return { n: base.n ** exp, d: base.d ** exp };
}

/** Controlla n e, per le geometriche, la grandezza del risultato. */
function checkN(spec: Spec, n: bigint): void {
  if (n < 1n || n > MAX_N[spec.kind]) throw new SequenceError('n', { max: String(MAX_N[spec.kind]) });
  if (spec.kind !== 'geometric') return;
  const abs = spec.step.n < 0n ? -spec.step.n : spec.step.n;
  const big = abs > spec.step.d ? abs : spec.step.d;
  if (Number(n) * Math.log10(Number(big)) > MAX_DIGITS) throw new SequenceError('tooBig');
}

/** Coppia (termine k, termine k+1) di una successione di tipo Fibonacci, k da 1. */
function fibPair(spec: Spec, k: bigint): [Frac, Frac] {
  let a = spec.first;
  let b = spec.step;
  for (let i = 1n; i < k; i++) [a, b] = [b, add(a, b)];
  return [a, b];
}

export function term(spec: Spec, n: bigint): Frac {
  checkN(spec, n);
  switch (spec.kind) {
    case 'arithmetic':
      return add(spec.first, mul(frac(n - 1n), spec.step));
    case 'geometric':
      return mul(spec.first, power(spec.step, n - 1n));
    case 'fibonacci':
      return fibPair(spec, n)[0];
    case 'squares':
      return frac(n * n);
    case 'triangular':
      return frac((n * (n + 1n)) / 2n);
    case 'primes':
      return frac(BigInt(primes()[Number(n) - 1]));
  }
}

/** Somma dei primi n termini. */
export function sum(spec: Spec, n: bigint): Frac {
  checkN(spec, n);
  switch (spec.kind) {
    case 'arithmetic':
      return mul(frac(n, 2n), add(spec.first, term(spec, n)));
    case 'geometric':
      if (equal(spec.step, ONE)) return mul(frac(n), spec.first);
      return mul(spec.first, div(sub(power(spec.step, n), ONE), sub(spec.step, ONE)));
    case 'fibonacci':
      // S(n) = F(n+2) − F(2)
      return sub(fibPair(spec, n + 1n)[1], spec.step);
    case 'squares':
      return frac((n * (n + 1n) * (2n * n + 1n)) / 6n);
    case 'triangular':
      return frac((n * (n + 1n) * (n + 2n)) / 6n);
    case 'primes':
      return frac(BigInt(primes().slice(0, Number(n)).reduce((s, p) => s + p, 0)));
  }
}

/** `count` termini consecutivi a partire dall'indice `from`, fermandosi al limite del tipo. */
export function terms(spec: Spec, from: bigint, count: number): Frac[] {
  const last = from + BigInt(count) - 1n;
  const end = last > MAX_N[spec.kind] ? MAX_N[spec.kind] : last;
  const out: Frac[] = [];
  if (end < from) return out;
  if (spec.kind === 'fibonacci') {
    let [a, b] = fibPair(spec, from);
    for (let i = from; i <= end; i++) {
      out.push(a);
      [a, b] = [b, add(a, b)];
    }
  } else if (spec.kind === 'geometric') {
    let a = term(spec, from);
    for (let i = from; i <= end; i++) {
      out.push(a);
      a = mul(a, spec.step);
    }
  } else {
    for (let i = from; i <= end; i++) out.push(term(spec, i));
  }
  return out;
}

export interface Match {
  spec: Spec;
  /** Indice (nella successione di `spec`) del primo termine successivo a quelli dati. */
  next: bigint;
}

/** Tutte le successioni note che producono i termini dati (almeno 3). */
export function recognize(values: Frac[]): Match[] {
  if (values.length < MIN_TERMS) throw new SequenceError('few', { min: MIN_TERMS });
  const count = BigInt(values.length);
  const [first, second] = values;
  const out: Match[] = [];
  const match = (kind: Kind, a: Frac, step: Frac, next: bigint) => out.push({ spec: { kind, first: a, step }, next });

  const d = sub(second, first);
  if (values.every((v, i) => i === 0 || equal(sub(v, values[i - 1]), d))) match('arithmetic', first, d, count + 1n);

  if (values.every((v) => v.n !== 0n)) {
    const r = div(second, first);
    if (values.every((v, i) => i === 0 || equal(div(v, values[i - 1]), r))) match('geometric', first, r, count + 1n);
  }

  const nonZero = values.some((v) => v.n !== 0n);
  if (nonZero && values.every((v, i) => i < 2 || equal(v, add(values[i - 1], values[i - 2])))) {
    match('fibonacci', first, second, count + 1n);
  }

  if (values.every((v) => v.d === 1n && v.n >= 0n)) {
    const ints = values.map((v) => v.n);
    // quadrati consecutivi da k² (k ≥ 0)
    const k = isqrt(ints[0]);
    if (ints.every((v, i) => v === (k + BigInt(i)) ** 2n)) match('squares', first, ONE, k + count);
    // triangolari consecutivi da T(t), t ≥ 0
    const t = (isqrt(8n * ints[0] + 1n) - 1n) / 2n;
    if (ints.every((v, i) => v === ((t + BigInt(i)) * (t + BigInt(i) + 1n)) / 2n)) match('triangular', first, ONE, t + count);
    if (ints[0] >= 2n && ints[0] <= BigInt(SIEVE_LIMIT)) {
      const list = primes();
      const start = list.indexOf(Number(ints[0]));
      if (start >= 0 && ints.every((v, i) => start + i < list.length && v === BigInt(list[start + i]))) {
        match('primes', first, ONE, BigInt(start) + count + 1n);
      }
    }
  }
  return out;
}

export type Lang = 'it' | 'en';

/** Elenco di termini: separati da spazi o punto e virgola; la virgola separa solo in inglese o se seguita da spazio. */
export function parseTerms(text: string, lang: Lang): Frac[] {
  const separator = lang === 'it' ? /(?:,(?=\s|$)|[\s;])+/ : /[\s;,]+/;
  const parts = text.split(separator).filter((x) => x !== '' && x !== '…' && x !== '...');
  if (parts.length > MAX_TERMS) throw new SequenceError('many', { max: MAX_TERMS });
  return parts.map((part) => {
    const value = parseEntry(part);
    if (!value) throw new SequenceError('entry', { x: part.slice(0, 40) });
    return value;
  });
}

/** Parametri scritti nel generatore. Lancia se un valore non è valido (la geometrica non ammette zeri). */
export function parseSpec(kind: Kind, firstText: string, stepText: string): Spec {
  if (kind !== 'arithmetic' && kind !== 'geometric' && kind !== 'fibonacci') return { kind, first: ONE, step: ONE };
  const first = parseEntry(firstText.trim());
  const step = parseEntry(stepText.trim());
  if (!first || !step) throw new SequenceError('param');
  if (kind === 'geometric' && (first.n === 0n || step.n === 0n)) throw new SequenceError('zero');
  return { kind, first, step };
}

export function parseIndex(text: string): bigint {
  const t = text.trim();
  if (!/^\d{1,19}$/.test(t)) throw new SequenceError('param');
  return BigInt(t);
}

/** Decimale esatto se ha al massimo 12 cifre dopo la virgola, altrimenti frazione «a/b». */
export function formatFrac(value: Frac, lang: Lang): string {
  if (value.d === 1n) return String(value.n);
  let places = 0;
  let scale = 1n;
  while (places < 12 && scale % value.d !== 0n) {
    places++;
    scale *= 10n;
  }
  if (scale % value.d !== 0n) return `${value.n}/${value.d}`;
  const abs = (value.n < 0n ? -value.n : value.n) * (scale / value.d);
  const digits = String(abs).padStart(places + 1, '0');
  return `${value.n < 0n ? '-' : ''}${digits.slice(0, -places)}${lang === 'it' ? ',' : '.'}${digits.slice(-places)}`;
}
