// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { frac } from '../fraction-calculator/fraction-calculator';
import { polynomialText, readCoefficients, solvePolynomial, solveSystem, squareFactor, isqrt, type Root } from './equation-solver';

const F = (...n: number[]) => n.map((x) => frac(BigInt(x)));
const exact = (r: Root[]) => r.map((x) => x.exact);
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9 * Math.max(1, Math.abs(b)));

describe('coefficienti', () => {
  it('vuoto vale zero, frazioni e decimali ammessi', () => {
    const r = readCoefficients(['1/2', '', '0,25'], 3);
    expect(r).toEqual({ ok: true, empty: false, values: [frac(1n, 2n), frac(0n), frac(1n, 4n)] });
    expect(readCoefficients(['', ''], 2)).toMatchObject({ ok: true, empty: true });
  });
  it('errori con la posizione del campo', () => {
    expect(readCoefficients(['1', 'a'], 2)).toEqual({ ok: false, error: 'syntax', index: 1 });
    expect(readCoefficients(['1/0'], 1)).toEqual({ ok: false, error: 'zeroDen', index: 0 });
    expect(readCoefficients(['10000000000000'], 1)).toEqual({ ok: false, error: 'tooBig', index: 0 });
  });
});

describe('utilità', () => {
  it('radice intera e fattori quadrati', () => {
    expect(isqrt(10n ** 40n)).toBe(10n ** 20n);
    expect(isqrt(99n)).toBe(9n);
    expect(squareFactor(72n)).toEqual({ k: 6n, m: 2n });
    expect(squareFactor(1000003n ** 2n)).toEqual({ k: 1000003n, m: 1n });
  });
  it('testo del polinomio', () => {
    expect(polynomialText(F(2, -3, 1))).toBe('2x² - 3x + 1');
    expect(polynomialText([frac(-1n), frac(1n, 2n), frac(0n)])).toBe('-x² + (1/2)x');
  });
});

describe('primo grado e casi degeneri', () => {
  it('soluzione esatta', () => expect(exact(solvePolynomial(F(3, -2)).roots)).toEqual(['2/3']));
  it('impossibile e indeterminata', () => {
    expect(solvePolynomial(F(0, 5)).status).toBe('none');
    expect(solvePolynomial(F(0, 0)).status).toBe('all');
  });
  it('coefficiente principale nullo abbassa il grado', () => {
    const s = solvePolynomial(F(0, 2, -4));
    expect(s.degree).toBe(1);
    expect(exact(s.roots)).toEqual(['2']);
    expect(s.steps[0].key).toBe('degree');
  });
});

describe('secondo grado', () => {
  it('radici razionali', () => expect(exact(solvePolynomial(F(2, -3, 1)).roots)).toEqual(['1/2', '1']));
  it('radice doppia', () => expect(solvePolynomial(F(1, -4, 4)).roots).toEqual([{ re: 2, im: 0, exact: '2', multiplicity: 2 }]));
  it('radicali', () => {
    const r = solvePolynomial(F(1, -1, -1)).roots;
    expect(exact(r)).toEqual(['(1 - √5)/2', '(1 + √5)/2']);
    close(r[1].re, 1.618033988749895);
    expect(exact(solvePolynomial(F(1, 0, -8)).roots)).toEqual(['-2√2', '2√2']);
    expect(exact(solvePolynomial(F(1, -4, 1)).roots)).toEqual(['2 - √3', '2 + √3']);
  });
  it('complesse coniugate', () => {
    expect(exact(solvePolynomial(F(1, 2, 5)).roots)).toEqual(['-1 - 2i', '-1 + 2i']);
    expect(exact(solvePolynomial(F(1, 0, 1)).roots)).toEqual(['-i', 'i']);
    expect(exact(solvePolynomial(F(1, 1, 1)).roots)).toEqual(['(-1 - i√3)/2', '(-1 + i√3)/2']);
  });
  it('radice piccola senza cancellazione', () => {
    const r = solvePolynomial(F(1, -100000000, 1)).roots;
    close(r[0].re * 1e8, 1);
  });
});

describe('terzo grado', () => {
  it('tre radici intere', () => expect(exact(solvePolynomial(F(1, -6, 11, -6)).roots)).toEqual(['1', '2', '3']));
  it('radici razionali non intere', () => expect(exact(solvePolynomial(F(6, -11, 6, -1)).roots)).toEqual(['1/3', '1/2', '1']));
  it('radici multiple', () => {
    expect(solvePolynomial(F(1, -3, 3, -1)).roots).toMatchObject([{ exact: '1', multiplicity: 3 }]);
    expect(solvePolynomial(F(1, -4, 5, -2)).roots).toMatchObject([{ exact: '1', multiplicity: 2 }, { exact: '2', multiplicity: 1 }]);
    expect(solvePolynomial(F(1, 0, 0, 0)).roots).toMatchObject([{ exact: '0', multiplicity: 3 }]);
  });
  it('una razionale e due complesse', () => expect(exact(solvePolynomial(F(1, -1, 1, -1)).roots)).toEqual(['1', '-i', 'i']));
  it('una razionale e due irrazionali', () => expect(exact(solvePolynomial(F(1, -1, -2, 2)).roots)).toEqual(['-√2', '1', '√2']));
  it('tre reali irrazionali', () => {
    // x³ - 3x + 1: radici 2cos(2πk/9)
    const r = solvePolynomial(F(1, 0, -3, 1)).roots;
    expect(r.map((x) => x.exact)).toEqual([null, null, null]);
    close(r[0].re, 2 * Math.cos((8 * Math.PI) / 9));
    close(r[1].re, 2 * Math.cos((4 * Math.PI) / 9));
    close(r[2].re, 2 * Math.cos((2 * Math.PI) / 9));
  });
  it('una reale irrazionale e due complesse', () => {
    const r = solvePolynomial(F(1, 0, 0, -2)).roots;
    close(r[0].re, Math.cbrt(2));
    close(r[2].re, -Math.cbrt(2) / 2);
    close(r[2].im, (Math.cbrt(2) * Math.sqrt(3)) / 2);
  });
  it('coefficienti ai limiti', () => {
    const r = solvePolynomial(F(1, 0, -1000000000000, 1)).roots;
    expect(r).toHaveLength(3);
    close(r[1].re * 1e12, 1);
  });
});

describe('sistemi', () => {
  it('2×2 con soluzione unica', () => {
    const s = solveSystem(F(2, 1, 5, 1, -1, 1), 2);
    expect(s.status).toBe('unique');
    expect(s.solution.map((v) => `${v.name}=${v.text}`)).toEqual(['x=2', 'y=1']);
    expect(s.steps[0].op).toBe('R1 ← R1 ÷ 2');
  });
  it('3×3 con scambio di righe e frazioni', () => {
    const s = solveSystem(F(0, 1, 1, 2, 1, 0, 1, 3, 1, 1, 0, 4), 3);
    expect(s.solution.map((v) => v.text)).toEqual(['5/2', '3/2', '1/2']);
    expect(s.steps[0].op).toBe('R1 ↔ R2');
  });
  it('impossibile', () => expect(solveSystem(F(1, 1, 1, 1, 1, 2), 2).status).toBe('none'));
  it('infinite soluzioni con parametro', () => {
    const s = solveSystem(F(1, 1, 2, 2, 2, 4), 2);
    expect(s).toMatchObject({ status: 'infinite', free: ['y'] });
    expect(s.solution).toEqual([{ name: 'x', text: '2 - y', value: null }]);
  });
  it('tutti zeri: tutte le incognite libere', () => {
    expect(solveSystem(F(0, 0, 0, 0, 0, 0), 2)).toMatchObject({ status: 'infinite', free: ['x', 'y'], solution: [] });
  });
});
