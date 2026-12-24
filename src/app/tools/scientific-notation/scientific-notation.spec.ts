// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { compute, engineering, eText, parseNumber, powerText, roundSig, scientific, siText, toDecimal, type Dec, type Op } from './scientific-notation';

const num = (text: string): Dec => {
  const p = parseNumber(text, 'it');
  if (!p.ok) throw new Error(`${text}: ${p.error}`);
  return p.value;
};
const run = (a: string, op: Op, b: string) => {
  const r = compute(num(a), op, num(b));
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe('parseNumber', () => {
  it('conta le cifre significative', () => {
    expect(num('0,004500').digits).toBe('4500');
    expect(num('100,0').digits).toBe('1000');
    expect(num('1002').digits).toBe('1002');
    expect(num('1500').digits).toBe('15');
    expect(num('1500,').digits).toBe('1500');
    expect(num('1,50e3').digits).toBe('150');
    expect(num('0,00').digits).toBe('0');
  });
  it('segnala gli zeri finali ambigui', () => {
    expect(parseNumber('1500', 'it')).toMatchObject({ ok: true, ambiguous: true });
    expect(parseNumber('1501', 'it')).toMatchObject({ ok: true, ambiguous: false });
  });
  it('accetta le varie scritture', () => {
    const forms = ['6,02e23', '6,02E+23', '6,02 × 10^23', '6,02·10²³', '6,02x10^23', '602 Z'];
    for (const f of forms) expect(scientific(num(f), 'it')).toEqual({ mantissa: '6,02', exp: 23 });
    expect(scientific(num('10⁻³'), 'it')).toEqual({ mantissa: '1', exp: -3 });
    expect(scientific(num('−1,6 × 10⁻¹⁹'), 'it')).toEqual({ mantissa: '-1,6', exp: -19 });
    for (const f of ['4,7µ', '4,7u', '4,7 μ']) expect(scientific(num(f), 'it').exp).toBe(-6);
    expect(scientific(num('5E'), 'it').exp).toBe(18);
    expect(scientific(num('5M'), 'it').exp).toBe(6);
    expect(scientific(num('5m'), 'it').exp).toBe(-3);
  });
  it('legge virgola e punto secondo la lingua', () => {
    expect(toDecimal(num('1.500'), 'it')).toBe('1.500');
    expect(toDecimal(num('1.5'), 'it')).toBe('1,5');
    expect(toDecimal(num('1.234,5'), 'it')).toBe('1.234,5');
    expect(toDecimal(num('0.001'), 'it')).toBe('0,001');
    const en = parseNumber('1,234.5', 'en');
    expect(en.ok && toDecimal(en.value, 'en')).toBe('1,234.5');
  });
  it('rifiuta testi non validi o troppo grandi', () => {
    expect(parseNumber('', 'it')).toEqual({ ok: false, error: 'empty' });
    for (const bad of ['abc', '1,2,3', '--4', 'e5', 'k', '1e', '5kk']) expect(parseNumber(bad, 'it')).toEqual({ ok: false, error: 'format' });
    expect(parseNumber('1e1001', 'it')).toEqual({ ok: false, error: 'exp' });
    expect(parseNumber('1'.repeat(101), 'it')).toEqual({ ok: false, error: 'digits' });
  });
});

describe('notazioni', () => {
  it('scientifica e ingegneristica', () => {
    const d = num('0,000047');
    expect(powerText(scientific(d, 'it'))).toBe('4,7 × 10⁻⁵');
    expect(powerText(engineering(d, 'it'))).toBe('47 × 10⁻⁶');
    expect(eText(engineering(num('100000'), 'it'))).toBe('100e3');
    expect(eText(scientific(num('0'), 'it'))).toBe('0e0');
  });
  it('prefissi SI della tabella BIPM', () => {
    expect(siText(num('0,000047'), 'it', 'F')).toBe('47 µF');
    expect(siText(num('2,4e9'), 'it', 'Hz')).toBe('2,4 GHz');
    expect(siText(num('12'), 'it', '')).toBe('12');
    expect(siText(num('1e30'), 'it', '')).toBe('1 Q');
    expect(siText(num('1e-30'), 'it', 'g')).toBe('1 qg');
    expect(siText(num('1e33'), 'it', '')).toBeNull();
  });
});

describe('cifre significative', () => {
  const sig = (t: string, n: number) => toDecimal(roundSig(num(t), n), 'it');
  it('arrotonda alla metà lontano dallo zero', () => {
    expect(sig('2,5', 1)).toBe('3');
    expect(sig('-2,5', 1)).toBe('-3');
    expect(sig('1,005', 3)).toBe('1,01');
    expect(sig('1234567', 3)).toBe('1.230.000');
  });
  it('gestisce il riporto e aggiunge zeri', () => {
    expect(roundSig(num('9,96'), 2)).toEqual({ neg: false, digits: '10', exp: 0 });
    expect(sig('1,5', 4)).toBe('1,500');
  });
});

describe('operazioni', () => {
  it('somma esatta e arrotondata alla posizione meno precisa', () => {
    const r = run('12,11', 'add', '0,3');
    expect(toDecimal(r.exact, 'it')).toBe('12,41');
    expect(toDecimal(r.rounded, 'it')).toBe('12,4');
    expect(toDecimal(run('0,1', 'add', '0,2').exact, 'it')).toBe('0,3');
    expect(toDecimal(run('1,0', 'sub', '1,0').rounded, 'it')).toBe('0,0');
  });
  it('prodotto e quoziente con le cifre del dato meno preciso', () => {
    const m = run('4,56', 'mul', '1,4');
    expect(toDecimal(m.exact, 'it')).toBe('6,384');
    expect(toDecimal(m.rounded, 'it')).toBe('6,4');
    const d = run('-1,00', 'div', '3,00');
    expect(d.truncated).toBe(true);
    expect(toDecimal(d.exact, 'it').startsWith('-0,333333333333')).toBe(true);
    expect(toDecimal(d.rounded, 'it')).toBe('-0,333');
    expect(run('1', 'div', '8').truncated).toBe(false);
  });
  it('il quoziente ha abbastanza cifre per ogni arrotondamento richiesto', () => {
    const d = run('2', 'div', '3');
    expect(toDecimal(roundSig(d.exact, 50), 'it')).toBe(`0,${'6'.repeat(49)}7`);
  });
  it('esponenti lontani e divisione per zero', () => {
    expect(scientific(run('6,022e23', 'mul', '1,602e-19').rounded, 'it')).toEqual({ mantissa: '9,647', exp: 4 });
    expect(compute(num('1'), 'div', num('0'))).toEqual({ ok: false, error: 'divZero' });
    expect(run('0', 'mul', '5').rule).toBe('zero');
  });
});
