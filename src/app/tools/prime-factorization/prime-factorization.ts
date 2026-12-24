// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Numeri primi e fattorizzazione con BigInt: Miller-Rabin deterministico e Pollard rho (variante di Brent). */

export const MAX_NUMBER = 10n ** 18n;
export const MAX_LIST = 20;
export const MAX_RANGE_WIDTH = 100_000n;

export type PrimeErrorCode = 'number' | 'tooBig' | 'few' | 'many' | 'range' | 'wide';

export class PrimeError extends Error {
  constructor(
    readonly code: PrimeErrorCode,
    readonly value = '',
  ) {
    super(code);
  }
}

/** Le prime dodici basi rendono il test esatto fino a circa 3,3·10^24. */
const BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  for (let b = base % mod; exp > 0n; exp >>= 1n) {
    if (exp & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
  }
  return result;
}

export function isPrime(n: bigint): boolean {
  if (n < 2n) return false;
  for (const p of BASES) if (n % p === 0n) return n === p;
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  return BASES.every((a) => {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) return true;
    for (let i = 1; i < s; i++) {
      x = (x * x) % n;
      if (x === n - 1n) return true;
    }
    return false;
  });
}

export function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export const lcm = (a: bigint, b: bigint): bigint => (a === 0n || b === 0n ? 0n : (a / gcd(a, b)) * b);

/** Un divisore proprio di un numero composto dispari. */
function pollard(n: bigint): bigint {
  for (let c = 1n; ; c++) {
    const f = (x: bigint): bigint => (x * x + c) % n;
    let y = 2n;
    let x = y;
    let saved = y;
    let g = 1n;
    for (let r = 1; g === 1n; r *= 2) {
      x = y;
      for (let i = 0; i < r; i++) y = f(y);
      for (let k = 0; k < r && g === 1n; k += 64) {
        saved = y;
        let q = 1n;
        for (let i = 0; i < Math.min(64, r - k); i++) {
          y = f(y);
          q = (q * (x > y ? x - y : y - x)) % n;
        }
        g = gcd(q, n);
      }
    }
    // il blocco ha superato il fattore: si ripercorre un passo alla volta
    if (g === n) {
      do {
        saved = f(saved);
        g = gcd(x - saved, n);
      } while (g === 1n);
    }
    if (g !== n) return g;
  }
}

export interface Factor {
  p: bigint;
  e: number;
}

/** Fattori primi in ordine crescente; elenco vuoto per 0 e 1. */
export function factorize(n: bigint): Factor[] {
  const primes: bigint[] = [];
  if (n < 2n) return [];
  for (let p = 2n; p < 1000n && p * p <= n; p += p === 2n ? 1n : 2n) {
    while (n % p === 0n) {
      primes.push(p);
      n /= p;
    }
  }
  const pending = n > 1n ? [n] : [];
  while (pending.length) {
    const m = pending.pop()!;
    if (isPrime(m)) primes.push(m);
    else {
      const d = pollard(m);
      pending.push(d, m / d);
    }
  }
  primes.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const out: Factor[] = [];
  for (const p of primes) {
    const last = out.at(-1);
    if (last?.p === p) last.e++;
    else out.push({ p, e: 1 });
  }
  return out;
}

/** Tutti i divisori, in ordine crescente (al massimo poco più di centomila fino a 10^18). */
export function divisors(factors: Factor[]): bigint[] {
  let out = [1n];
  for (const { p, e } of factors) {
    const next: bigint[] = [];
    let power = 1n;
    for (let i = 0; i <= e; i++, power *= p) for (const d of out) next.push(d * power);
    out = next;
  }
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Intero non negativo; accetta le migliaia raggruppate («1.000.000», «1 000 000», «1,000,000»). */
export function parseNumber(text: string): bigint {
  const t = text.trim();
  if (!/^\d+$/.test(t) && !/^[1-9]\d{0,2}([ .,'_\u00a0\u202f])\d{3}(\1\d{3})*$/.test(t)) throw new PrimeError('number', t.slice(0, 40));
  const digits = t.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (digits.length > 19 || BigInt(digits) > MAX_NUMBER) throw new PrimeError('tooBig', t.slice(0, 40));
  return BigInt(digits);
}

/** Numeri separati da spazi, virgole, punto e virgola o a capo. */
export function parseList(text: string): bigint[] {
  const tokens = text.split(/[\s,;]+/).filter((x) => x !== '');
  if (tokens.length < 2) throw new PrimeError('few');
  if (tokens.length > MAX_LIST) throw new PrimeError('many');
  return tokens.map((x) => {
    // uno zero iniziale («000») tradisce una virgola usata per le migliaia
    if (/^0\d/.test(x)) throw new PrimeError('number', x.slice(0, 40));
    return parseNumber(x);
  });
}

/** Primi compresi fra `from` e `to` (estremi inclusi). */
export function primesBetween(from: bigint, to: bigint): bigint[] {
  if (from > to) throw new PrimeError('range');
  if (to - from > MAX_RANGE_WIDTH) throw new PrimeError('wide');
  const lo = from < 2n ? 2n : from;
  if (lo > to) return [];
  const size = Number(to - lo) + 1;
  const composite = new Uint8Array(size);
  // si scartano i multipli dei primi piccoli, il resto passa da Miller-Rabin
  for (let p = 2; p < 1000; p++) {
    let prime = true;
    for (let d = 2; d * d <= p; d++) if (p % d === 0) prime = false;
    if (!prime) continue;
    const bp = BigInt(p);
    let start = Number((bp - (lo % bp)) % bp);
    if (lo + BigInt(start) === bp) start += p;
    for (let i = start; i < size; i += p) composite[i] = 1;
  }
  const out: bigint[] = [];
  for (let i = 0; i < size; i++) {
    if (composite[i]) continue;
    const n = lo + BigInt(i);
    if (isPrime(n)) out.push(n);
  }
  return out;
}
