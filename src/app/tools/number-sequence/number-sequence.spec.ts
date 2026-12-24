// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { frac } from '../matrix-calculator/matrix-calculator';
import {
  SequenceError, formatFrac, isqrt, parseIndex, parseSpec, parseTerms, primes, recognize, sum, term, terms, type Kind,
} from './number-sequence';

const code = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return e instanceof SequenceError ? e.code : 'other';
  }
  return 'ok';
};
const spec = (kind: Kind, a = '1', b = '1') => parseSpec(kind, a, b);
const text = (values: ReturnType<typeof terms>) => values.map((v) => formatFrac(v, 'en')).join(' ');
const found = (input: string) => recognize(parseTerms(input, 'en'));
const kinds = (input: string) => found(input).map((m) => m.spec.kind);

describe('successioni: generazione', () => {
  it('valori noti (OEIS): Fibonacci, quadrati, triangolari, primi', () => {
    expect(text(terms(spec('fibonacci'), 1n, 10))).toBe('1 1 2 3 5 8 13 21 34 55');
    expect(term(spec('fibonacci'), 100n).n).toBe(354224848179261915075n);
    expect(text(terms(spec('fibonacci', '2', '1'), 1n, 6))).toBe('2 1 3 4 7 11');
    expect(text(terms(spec('squares'), 1n, 5))).toBe('1 4 9 16 25');
    expect(text(terms(spec('triangular'), 1n, 5))).toBe('1 3 6 10 15');
    expect(text(terms(spec('primes'), 1n, 6))).toBe('2 3 5 7 11 13');
    expect(term(spec('primes'), 10_000n).n).toBe(104729n);
    expect(term(spec('primes'), 100_000n).n).toBe(1299709n);
    expect(primes().length).toBe(100_000);
  });

  it('somme', () => {
    expect(sum(spec('arithmetic'), 100n).n).toBe(5050n);
    expect(sum(spec('geometric', '1', '2'), 64n).n).toBe(18446744073709551615n);
    expect(formatFrac(sum(spec('geometric', '1', '1/2'), 4n), 'en')).toBe('1.875');
    expect(sum(spec('geometric', '3', '1'), 5n).n).toBe(15n);
    expect(sum(spec('geometric', '1', '-2'), 4n).n).toBe(-5n);
    expect(sum(spec('fibonacci'), 10n).n).toBe(143n);
    expect(sum(spec('fibonacci'), 1n).n).toBe(1n);
    expect(sum(spec('squares'), 10n).n).toBe(385n);
    expect(sum(spec('triangular'), 4n).n).toBe(20n);
    expect(sum(spec('primes'), 10n).n).toBe(129n);
  });

  it('limiti di posizione e grandezza', () => {
    expect(code(() => term(spec('arithmetic'), 0n))).toBe('n');
    expect(code(() => term(spec('fibonacci'), 10_001n))).toBe('n');
    expect(code(() => sum(spec('fibonacci'), 10_000n))).toBe('ok');
    expect(code(() => term(spec('geometric', '1', '1000'), 10_000n))).toBe('tooBig');
    expect(code(() => term(spec('geometric', '1', '-1'), 10_000n))).toBe('ok');
    expect(terms(spec('primes'), 99_999n, 5)).toHaveLength(2);
  });

  it('parametri non validi', () => {
    expect(code(() => spec('arithmetic', 'x', '1'))).toBe('param');
    expect(code(() => spec('geometric', '1', '0'))).toBe('zero');
    expect(code(() => spec('geometric', '0', '2'))).toBe('zero');
    expect(code(() => spec('squares', '', ''))).toBe('ok');
    expect(code(() => parseIndex('1.5'))).toBe('param');
    expect(parseIndex(' 12 ')).toBe(12n);
  });
});

describe('successioni: riconoscimento', () => {
  it('riconosce ogni tipo e dà l’indice successivo', () => {
    expect(kinds('5 8 11 14')).toEqual(['arithmetic']);
    expect(kinds('8 4 2 1')).toEqual(['geometric']);
    expect(kinds('3 4 7 11 18')).toEqual(['fibonacci']);
    expect(found('16 25 36')[0]).toMatchObject({ spec: { kind: 'squares' }, next: 7n });
    expect(found('6 10 15')[0]).toMatchObject({ spec: { kind: 'triangular' }, next: 6n });
    expect(found('7 11 13 17')[0]).toMatchObject({ spec: { kind: 'primes' }, next: 8n });
    expect(found('0 1 4 9')[0]).toMatchObject({ spec: { kind: 'squares' }, next: 4n });
  });

  it('frazioni e decimali sono esatti, più regole possono coincidere', () => {
    expect(kinds('0.1 0.3 0.5')).toEqual(['arithmetic']);
    expect(found('1 1/3 1/9')[0].spec.step).toEqual(frac(1n, 3n));
    expect(kinds('1 1 1')).toEqual(['arithmetic', 'geometric']);
    expect(kinds('0 0 0')).toEqual(['arithmetic']);
    expect(kinds('0.1 0.2 0.3')).toEqual(['arithmetic', 'fibonacci']);
    expect(kinds('1 2 3')).toEqual(['arithmetic', 'fibonacci']);
    expect(kinds('4 9 7')).toEqual([]);
  });

  it('pochi, troppi o errati', () => {
    expect(code(() => found('1 2'))).toBe('few');
    expect(code(() => parseTerms('1 due 3', 'it'))).toBe('entry');
    expect(code(() => parseTerms('1 '.repeat(101), 'it'))).toBe('many');
    expect(parseTerms('1,5; 2, 3 …', 'it')).toEqual([frac(3n, 2n), frac(2n), frac(3n)]);
  });
});

describe('successioni: supporto', () => {
  it('radice intera e formato', () => {
    expect(isqrt(10n ** 40n)).toBe(10n ** 20n);
    expect(isqrt(99n)).toBe(9n);
    expect(formatFrac(frac(-1n, 8n), 'it')).toBe('-0,125');
    expect(formatFrac(frac(1n, 3n), 'it')).toBe('1/3');
    expect(formatFrac(frac(12n), 'en')).toBe('12');
  });
});
