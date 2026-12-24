// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_NUMBER, PrimeError, divisors, factorize, gcd, isPrime, lcm, parseList, parseNumber, primesBetween,
} from './prime-factorization';

const f = (n: bigint): string => factorize(n).map((x) => (x.e > 1 ? `${x.p}^${x.e}` : `${x.p}`)).join(' ');
const code = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return (e as PrimeError).code;
  }
  return '';
};

describe('prime-factorization', () => {
  it('primalità, compresi gli pseudoprimi noti', () => {
    for (const p of [2n, 3n, 37n, 41n, 1000000007n, 2147483647n, 2305843009213693951n, 999999999999999989n]) expect(isPrime(p)).toBe(true);
    // 0, 1, numeri di Carmichael e pseudoprimi forti per le prime basi
    for (const n of [0n, 1n, 4n, 561n, 2047n, 3215031751n, 3825123056546413051n]) expect(isPrime(n)).toBe(false);
  });

  it('fattorizzazione', () => {
    expect(f(0n)).toBe('');
    expect(f(1n)).toBe('');
    expect(f(360n)).toBe('2^3 3^2 5');
    expect(f(97n)).toBe('97');
    expect(f(MAX_NUMBER)).toBe('2^18 5^18');
    expect(f(1000000007n * 998244353n)).toBe('998244353 1000000007');
    expect(f(999999937n ** 2n)).toBe('999999937^2');
    expect(f(1009n ** 3n)).toBe('1009^3');
    expect(f(999999999999999999n)).toBe('3^4 7 11 13 19 37 52579 333667');
  });

  it('il prodotto dei fattori ridà il numero', () => {
    for (let n = 2n; n < 3000n; n++) expect(factorize(n).reduce((s, x) => s * x.p ** BigInt(x.e), 1n)).toBe(n);
  });

  it('divisori', () => {
    expect(divisors(factorize(28n))).toEqual([1n, 2n, 4n, 7n, 14n, 28n]);
    expect(divisors(factorize(1n))).toEqual([1n]);
    expect(divisors(factorize(897612484786617600n))).toHaveLength(103680);
  });

  it('MCD e mcm', () => {
    expect(gcd(48n, 18n)).toBe(6n);
    expect(gcd(0n, 5n)).toBe(5n);
    expect(lcm(4n, 6n)).toBe(12n);
    expect(lcm(0n, 6n)).toBe(0n);
  });

  it('lettura dei numeri', () => {
    expect(parseNumber(' 1.000.000 ')).toBe(1000000n);
    expect(parseNumber('1,000')).toBe(1000n);
    expect(parseNumber('007')).toBe(7n);
    for (const bad of ['', '-3', '1,5', '1.000,000', 'abc', '1e3']) expect(code(() => parseNumber(bad))).toBe('number');
    expect(code(() => parseNumber('1000000000000000001'))).toBe('tooBig');
    expect(parseList('12, 18;24\n30')).toEqual([12n, 18n, 24n, 30n]);
    expect(code(() => parseList('12'))).toBe('few');
    expect(code(() => parseList('1,000,000'))).toBe('number');
    expect(code(() => parseList(Array(21).fill('2').join(' ')))).toBe('many');
  });

  it('primi in un intervallo', () => {
    expect(primesBetween(0n, 30n)).toEqual([2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n]);
    expect(primesBetween(997n, 1009n)).toEqual([997n, 1009n]);
    expect(primesBetween(0n, 1n)).toEqual([]);
    expect(primesBetween(1n, 100000n)).toHaveLength(9592);
    expect(primesBetween(999999999999999980n, 999999999999999999n)).toEqual([999999999999999989n]);
    expect(code(() => primesBetween(5n, 4n))).toBe('range');
    expect(code(() => primesBetween(0n, 100001n))).toBe('wide');
  });
});
