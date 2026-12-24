// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';
import {
  arrangements, atLeastOne, binomial, birthdayPeople, birthdayShared, choose, chooseRepeated, counts, describeBig, factorial,
  formatPercent, multinomial, noneOf, parseCount, parseGroups, parseProbability, trialsFor,
} from './combinatorics-calculator';

describe('conteggi', () => {
  it('fattoriale e valori noti', () => {
    expect(factorial(0)).toBe(1n);
    expect(factorial(20)).toBe(2432902008176640000n);
    expect(factorial(25)).toBe(15511210043330985984000000n);
  });
  it('lotterie note e simmetria', () => {
    expect(choose(49, 6)).toBe(13983816n);
    expect(choose(90, 6)).toBe(622614630n);
    expect(choose(52, 5)).toBe(2598960n);
    expect(choose(100, 98)).toBe(choose(100, 2));
  });
  it('n = 10, k = 3', () => {
    expect(counts(10, 3)).toEqual({ permutations: 3628800n, arrangements: 720n, arrangementsRep: 1000n, combinations: 120n, combinationsRep: 220n });
  });
  it('casi limite', () => {
    expect(arrangements(3, 5)).toBe(0n);
    expect(choose(3, 5)).toBe(0n);
    expect(choose(0, 0)).toBe(1n);
    expect(chooseRepeated(0, 0)).toBe(1n);
    expect(chooseRepeated(0, 2)).toBe(0n);
    expect(chooseRepeated(3, 5)).toBe(21n);
    expect(counts(0, 0).arrangementsRep).toBe(1n);
  });
  it('anagrammi e gruppi', () => {
    expect(multinomial(parseGroups('MISSISSIPPI')!.sizes)).toBe(34650n);
    expect(multinomial(parseGroups('4, 4, 2, 1')!.sizes)).toBe(34650n);
    expect(parseGroups('Anna')).toEqual({ sizes: [2, 2], total: 4 });
    expect(parseGroups('')).toBeNull();
    expect(parseGroups('0 0')).toBeNull();
    expect(parseGroups('20000')).toBeNull();
  });
  it('parseCount', () => {
    expect(parseCount(' 10 000 ', 10_000)).toBe(10000);
    for (const bad of ['', '-1', '1,5', '10001', 'abc']) expect(parseCount(bad, 10_000)).toBeNull();
  });
  it('numeri grandi', () => {
    expect(describeBig(13983816n, 'it').exact).toBe('13.983.816');
    expect(describeBig(13983816n, 'en').exact).toBe('13,983,816');
    // 100! = 9,332621544… × 10^157
    expect(describeBig(factorial(100), 'it')).toEqual({ digits: 158, exact: null, mantissa: '9,332622', exponent: 157 });
    expect(describeBig(10n ** 40n - 1n, 'en')).toEqual({ digits: 40, exact: null, mantissa: '1.000000', exponent: 40 });
  });
});

describe('probabilità', () => {
  it('binomiale: 10 lanci di moneta, 5 teste', () => {
    const b = binomial(10, 0.5, 5);
    expect(b.exactly).toBeCloseTo(252 / 1024, 12);
    expect(b.atMost).toBeCloseTo(638 / 1024, 12);
    expect(b.atLeast).toBeCloseTo(638 / 1024, 12);
    expect(b.mean).toBe(5);
    expect(b.deviation).toBeCloseTo(Math.sqrt(2.5), 12);
  });
  it('binomiale agli estremi', () => {
    expect(binomial(5, 0, 0).exactly).toBe(1);
    expect(binomial(5, 1, 5).exactly).toBe(1);
    expect(binomial(5, 1, 4).atMost).toBe(0);
    expect(binomial(0, 0.3, 0).exactly).toBe(1);
    expect(binomial(100_000, 0.5, 50_000).exactly).toBeCloseTo(0.0025231, 6);
  });
  it('almeno uno', () => {
    expect(atLeastOne(1 / 6, 4)).toBeCloseTo(671 / 1296, 12);
    expect(atLeastOne(1e-12, 1)).toBeCloseTo(1e-12, 20);
    expect(atLeastOne(1, 0)).toBe(0);
    expect(atLeastOne(1, 3)).toBe(1);
    expect(trialsFor(1 / 6, 0.5)).toBe(4);
    expect(trialsFor(0.5, 0.75)).toBe(2);
    expect(trialsFor(0, 0.5)).toBeNull();
    expect(trialsFor(1, 0.99)).toBe(1);
  });
  it('né certo né impossibile per arrotondamento', () => {
    expect(formatPercent(atLeastOne(0.5, 100), 'it')).toBe('> 99,9999%');
    expect(noneOf(0.5, 100)).toBeCloseTo(2 ** -100, 40);
    expect(formatPercent(noneOf(0.5, 100_000), 'it')).toBe('< 10^-300%');
    expect(formatPercent(binomial(100_000, 0.5, 0).exactly, 'it')).toBe('< 10^-300%');
    expect(binomial(10, 0.5, 10).atMost).toBe(1);
    expect(binomial(10, 0.5, 0).atLeast).toBe(1);
  });
  it('compleanni', () => {
    expect(birthdayShared(23, 365)).toBeCloseTo(0.5072972343, 9);
    expect(birthdayShared(57, 365)).toBeCloseTo(0.9901224593, 9);
    expect(birthdayShared(1, 365)).toBe(0);
    expect(birthdayShared(366, 365)).toBe(1);
    expect(birthdayPeople(365, 0.5)).toBe(23);
    expect(birthdayPeople(365, 0.99)).toBe(57);
    expect(birthdayPeople(1, 0.5)).toBe(2);
  });
  it('lettura e scrittura delle probabilità', () => {
    const it_ = (s: string) => parseDecimal(s, 'it');
    expect(parseProbability('1/6', it_)).toBeCloseTo(1 / 6, 12);
    expect(parseProbability('25%', it_)).toBe(0.25);
    expect(parseProbability('0,25', it_)).toBe(0.25);
    for (const bad of ['2', '-0,1', '1/0', '150%', 'x', '']) expect(parseProbability(bad, it_)).toBeNull();
    expect(formatPercent(0.5072972343, 'it')).toBe('50,7297%');
    expect(formatPercent(0, 'it')).toBe('0%');
    expect(formatPercent(1, 'en')).toBe('100%');
    expect(formatPercent(1 - 1e-9, 'en')).toBe('> 99.9999%');
    expect(formatPercent(1 / 13983816, 'it')).toBe('7,151 × 10^-6%');
  });
});
