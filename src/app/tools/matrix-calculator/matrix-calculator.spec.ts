// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MatrixError, addMatrices, convertSeparators, determinant, formatFrac, frac, identity, inverse, multiply, parseEntry, parseMatrix,
  power, rref, transpose, type Matrix,
} from './matrix-calculator';

const m = (t: string): Matrix => parseMatrix(t, 'en', 'A');
const out = (a: Matrix): string[][] => a.map((r) => r.map((x) => formatFrac(x, 'fraction', 'en')));
const code = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return (e as MatrixError).code;
  }
  return '';
};

describe('matrix-calculator: lettura', () => {
  it('interi, decimali e frazioni esatte', () => {
    expect(parseEntry('0,1')).toEqual(frac(1n, 10n));
    expect(parseEntry('-6/8')).toEqual(frac(-3n, 4n));
    expect(parseEntry('−.5')).toEqual(frac(-1n, 2n));
    for (const bad of ['', '-', '1/0', '1/2/3', 'x', '1.', '1e3', '9'.repeat(31)]) expect(parseEntry(bad)).toBeNull();
  });

  it('separatori secondo la lingua', () => {
    expect(out(parseMatrix('1,5; 2\n3, 4', 'it', 'A'))).toEqual([['3/2', '2'], ['3', '4']]);
    expect(out(m('1,2\n3, 4\n\n'))).toEqual([['1', '2'], ['3', '4']]);
    expect(convertSeparators('1,5 2, 3', 'it', 'en')).toBe('1.5 2, 3');
    expect(convertSeparators('1,5', 'en', 'it')).toBe('1 5');
  });

  it('errori', () => {
    expect(code(() => m('  '))).toBe('empty');
    expect(code(() => m('1 2\n3'))).toBe('ragged');
    expect(code(() => m('1 2 3 4 5 6 7'))).toBe('size');
    expect(code(() => m('1\n2\n3\n4\n5\n6\n7'))).toBe('size');
    expect(code(() => m('1 a'))).toBe('entry');
  });
});

describe('matrix-calculator: operazioni', () => {
  const a = m('1 2\n3 4');
  const b = m('5 6\n7 8');

  it('somma, differenza, prodotto, trasposta', () => {
    expect(out(addMatrices(a, b))).toEqual([['6', '8'], ['10', '12']]);
    expect(out(addMatrices(a, b, -1))).toEqual([['-4', '-4'], ['-4', '-4']]);
    expect(out(multiply(a, b))).toEqual([['19', '22'], ['43', '50']]);
    expect(out(transpose(m('1 2 3\n4 5 6')))).toEqual([['1', '4'], ['2', '5'], ['3', '6']]);
    expect(code(() => addMatrices(a, m('1 2')))).toBe('sameSize');
    expect(code(() => multiply(a, m('1 2')))).toBe('mulSize');
  });

  it('determinante', () => {
    expect(determinant(a)).toEqual(frac(-2n));
    expect(determinant(m('0 1\n1 0'))).toEqual(frac(-1n));
    expect(determinant(m('2 -3 1\n2 0 -1\n1 4 5'))).toEqual(frac(49n));
    expect(determinant(m('1 2 3\n4 5 6\n7 8 9'))).toEqual(frac(0n));
    expect(code(() => determinant(m('1 2')))).toBe('square');
  });

  it('determinante di Hilbert 4x4 esatto (1/6048000)', () => {
    const h = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => frac(1n, BigInt(i + j + 1))));
    expect(determinant(h)).toEqual(frac(1n, 6048000n));
  });

  it('inversa', () => {
    expect(out(inverse(a).matrix)).toEqual([['-2', '1'], ['3/2', '-1/2']]);
    expect(multiply(a, inverse(a).matrix)).toEqual(identity(2));
    expect(code(() => inverse(m('1 2\n2 4')))).toBe('singular');
    expect(code(() => inverse(m('1 2')))).toBe('square');
  });

  it('riduzione a gradini e rango', () => {
    const r = rref(m('1 2 3\n4 5 6\n7 8 9'));
    expect(r.rank).toBe(2);
    expect(out(r.matrix)).toEqual([['1', '0', '-1'], ['0', '1', '2'], ['0', '0', '0']]);
    expect(rref(m('0 0\n0 0')).rank).toBe(0);
    expect(rref(m('0 1\n1 0')).steps).toEqual([{ kind: 'swap', a: 1, b: 2 }]);
  });

  it('potenze', () => {
    expect(out(power(m('1 1\n1 0'), 10))).toEqual([['89', '55'], ['55', '34']]);
    expect(power(a, 0)).toEqual(identity(2));
    expect(power(a, -1)).toEqual(inverse(a).matrix);
    expect(code(() => power(a, 21))).toBe('exponent');
    expect(code(() => power(a, 1.5))).toBe('exponent');
    expect(code(() => power(m('1 2'), 2))).toBe('square');
  });

  it('formato', () => {
    expect(formatFrac(frac(-2n, 3n), 'decimal', 'it')).toBe('≈-0,666667');
    expect(formatFrac(frac(1n, 4n), 'decimal', 'en')).toBe('0.25');
    expect(formatFrac(frac(-1n, 10n ** 9n), 'decimal', 'en')).toBe('≈0');
    expect(formatFrac(frac(7n), 'decimal', 'it')).toBe('7');
  });
});
