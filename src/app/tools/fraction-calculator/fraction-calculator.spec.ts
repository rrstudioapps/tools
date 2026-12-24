// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { add, div, formatDecimal, formatFrac, formatMixed, frac, mul, operate, parseFraction, readingSteps, sub, toDecimal, type Parsed } from './fraction-calculator';

function p(text: string): Parsed {
  const r = parseFraction(text);
  if (!r.ok) throw new Error(r.error);
  return r;
}
const val = (t: string): string => formatFrac(p(t).value);
const dec = (n: bigint, d: bigint): string => formatDecimal(toDecimal(frac(n, d)), 'it');

describe('lettura', () => {
  it('interi, frazioni, misti e decimali', () => {
    expect(val('7')).toBe('7');
    expect(val('6/8')).toBe('3/4');
    expect(val('1 3/4')).toBe('7/4');
    expect(val('-1 3/4')).toBe('-7/4');
    expect(val('−2 / 4')).toBe('-1/2');
    expect(val('0,75')).toBe('3/4');
    expect(val('.5')).toBe('1/2');
    expect(val('5.')).toBe('5');
    expect(val('-0')).toBe('0');
  });
  it('decimali periodici', () => {
    expect(val('0,(3)')).toBe('1/3');
    expect(val('0,1(6)')).toBe('1/6');
    expect(val('0.(9)')).toBe('1');
    expect(val('0,(142857)')).toBe('1/7');
    expect(val('-2,(36)')).toBe('-26/11');
    expect(val(',(3)')).toBe('1/3');
  });
  it('errori', () => {
    const err = (t: string) => {
      const r = parseFraction(t);
      return r.ok ? '' : r.error;
    };
    expect(err('  ')).toBe('empty');
    expect(err('1/0')).toBe('zeroDen');
    expect(err('1.000,5')).toBe('syntax');
    expect(err('3/-4')).toBe('syntax');
    expect(err('1 2')).toBe('syntax');
    expect(err('.')).toBe('syntax');
    expect(err('-')).toBe('syntax');
    expect(err('1'.repeat(101))).toBe('tooLong');
  });
});

describe('scrittura', () => {
  it('numero misto', () => {
    expect(formatMixed(frac(7n, 4n))).toBe('1 3/4');
    expect(formatMixed(frac(-7n, 4n))).toBe('-1 3/4');
    expect(formatMixed(frac(3n, 4n))).toBeNull();
    expect(formatMixed(frac(8n, 4n))).toBeNull();
  });
  it('decimale finito e periodico', () => {
    expect(dec(1n, 8n)).toBe('0,125');
    expect(dec(1n, 7n)).toBe('0,(142857)');
    expect(dec(1n, 6n)).toBe('0,1(6)');
    expect(dec(-22n, 7n)).toBe('-3,(142857)');
    expect(dec(4n, 2n)).toBe('2');
    expect(formatDecimal(toDecimal(frac(1n, 3n)), 'en')).toBe('0.(3)');
  });
  it('periodo troncato oltre il limite, riconosciuto se sta esattamente nel limite', () => {
    expect(toDecimal(frac(1n, 7n), 6).repeat).toBe('142857');
    expect(toDecimal(frac(1n, 7n), 5)).toMatchObject({ fixed: '14285', repeat: '', truncated: true });
    expect(toDecimal(frac(1n, 8n), 3).truncated).toBe(false);
  });
});

describe('operazioni', () => {
  it('aritmetica esatta', () => {
    expect(add(frac(1n, 3n), frac(1n, 6n))).toEqual({ n: 1n, d: 2n });
    expect(sub(frac(1n, 2n), frac(3n, 4n))).toEqual({ n: -1n, d: 4n });
    expect(mul(frac(2n, 3n), frac(3n, 4n))).toEqual({ n: 1n, d: 2n });
    expect(div(frac(1n, 2n), frac(-1n, 4n))).toEqual({ n: -2n, d: 1n });
  });
  it('somma con denominatore comune e passaggi', () => {
    const r = operate(p('1 1/2'), 'add', p('2/6'));
    expect(r.ok && formatFrac(r.value)).toBe('11/6');
    expect(r.ok && r.steps.map((s) => s.key)).toEqual(['convert', 'simplify', 'common', 'add']);
    expect(r.ok && r.steps.at(-1)!.math).toBe('9/6 + 2/6 = (9 + 2)/6 = 11/6');
  });
  it('divisione per la reciproca, anche negativa', () => {
    const r = operate(p('3/4'), 'div', p('-1/6'));
    expect(r.ok && formatFrac(r.value)).toBe('-9/2');
    expect(r.ok && r.steps[0].math).toBe('3/4 ÷ (-1/6) = 3/4 × (-6) = -18/4');
  });
  it('divisione per zero', () => {
    expect(operate(p('1'), 'div', p('0/5'))).toEqual({ ok: false, error: 'divZero' });
  });
  it('numeri molto grandi senza perdita', () => {
    const r = operate(p('100000000000000000001/3'), 'sub', p('1/3'));
    expect(r.ok && formatFrac(r.value)).toBe('100000000000000000000/3');
  });
  it('passaggi del periodico', () => {
    expect(readingSteps(p('0,1(6)'))).toEqual([
      { key: 'periodic', math: '0,1(6) = 15/90' },
      { key: 'simplify', math: '15/90 = (15 ÷ 15)/(90 ÷ 15) = 1/6' },
    ]);
  });
});
