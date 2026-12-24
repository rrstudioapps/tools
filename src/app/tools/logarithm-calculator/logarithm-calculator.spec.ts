// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { antilog, fieldsFor, logBase, parseValue, show, solve, type Input, type Outcome } from './logarithm-calculator';

const base: Input = {
  mode: 'log',
  rule: 'product',
  kind: 'power',
  dir: 'toDb',
  from: 'h',
  values: { base: '10', x: '1000', y: '3', m: '8', n: '4', value: '2', ref: '1', db: '3', h: '0,001', ph: '7', oh: '0,001', poh: '2' },
};
const run = (patch: Partial<Omit<Input, 'values'>>, values: Partial<Input['values']> = {}) =>
  solve({ ...base, ...patch, values: { ...base.values, ...values } }, 'it');
const rows = (o: Outcome) => {
  if (!o.ok) throw new Error(`${o.field}: ${o.error}`);
  return Object.fromEntries(o.rows.map((r) => [r.key, r.text]));
};

describe('logaritmo e antilogaritmo', () => {
  it('valori esatti e costanti', () => {
    expect(logBase(1000, 10)).toBe(3);
    expect(logBase(1024, 2)).toBe(10);
    expect(logBase(243, 3)).toBe(5);
    expect(logBase(8, 0.5)).toBe(-3);
    expect(parseValue(' E ', 'it')).toBe(Math.E);
    expect(parseValue('π', 'en')).toBe(Math.PI);
  });
  it('mostra il risultato e i logaritmi comuni', () => {
    expect(rows(run({}, { base: 'e', x: '10' }))).toMatchObject({ result: '2,302585093', log10: '1' });
    expect(rows(run({}, { base: '2', x: '10' }))['result']).toBe('3,3219280949');
  });
  it('antilogaritmo, anche fuori dai limiti della virgola mobile', () => {
    expect(antilog(10, 3)).toEqual({ value: 1000 });
    expect(rows(run({ mode: 'antilog' }, { base: '2', y: '10' }))['result']).toBe('1.024');
    // 2^5000 = 1,412467…e1505
    expect(rows(run({ mode: 'antilog' }, { base: '2', y: '5000' }))['result']).toBe('1,412467e1505');
    expect(rows(run({ mode: 'antilog' }, { base: '10', y: '-400' }))['result']).toBe('1e-400');
    expect(antilog(10, 1e9)).toBeNull();
  });
  it('errori', () => {
    const fail = (field: string, error: string) => ({ ok: false, field, error });
    expect(run({}, { base: '1' })).toEqual(fail('base', 'base'));
    expect(run({}, { base: '-2' })).toEqual(fail('base', 'base'));
    expect(run({}, { x: '0' })).toEqual(fail('x', 'positive'));
    expect(run({}, { x: 'abc' })).toEqual(fail('x', 'number'));
    expect(run({ mode: 'antilog' }, { y: '1e12' })).toEqual(fail('y', 'range'));
    expect(run({ mode: 'rules' }, { n: '0' })).toEqual(fail('n', 'positive'));
    expect(run({ mode: 'rules', rule: 'root' }, { n: '0' })).toEqual(fail('n', 'root'));
  });
});

describe('proprietà', () => {
  it('prodotto e quoziente', () => {
    const p = run({ mode: 'rules' }, { base: '2' });
    expect(rows(p)['result']).toBe('5');
    expect(p.ok && p.steps).toEqual(['log(base 2)(8 · 4) = log(base 2)(8) + log(base 2)(4)', '= 3 + 2', '= 5']);
    expect(rows(run({ mode: 'rules', rule: 'quotient' }, { base: '2' }))['result']).toBe('1');
  });
  it('potenza e radice, con esponente negativo tra parentesi', () => {
    const p = run({ mode: 'rules', rule: 'power' }, { base: '2', n: '-2' });
    expect(rows(p)['result']).toBe('-6');
    expect(p.ok && p.steps[1]).toBe('= (-2) · 3');
    expect(rows(run({ mode: 'rules', rule: 'root' }, { base: '2', n: '3' }))['result']).toBe('1');
  });
});

describe('decibel', () => {
  it('potenza e ampiezza', () => {
    expect(rows(run({ mode: 'db' }))['db']).toBe('3,0102999566 dB');
    expect(rows(run({ mode: 'db', kind: 'amplitude' }))['db']).toBe('6,0205999133 dB');
  });
  it('da dB a rapporto e valore', () => {
    expect(rows(run({ mode: 'db', dir: 'fromDb' }, { db: '30', ref: '2' }))).toEqual({ ratio: '1.000', value: '2.000' });
    expect(run({ mode: 'db', dir: 'fromDb' }, { db: '100000' })).toEqual({ ok: false, field: 'db', error: 'range' });
    expect(run({ mode: 'db' }, { ref: '0' })).toEqual({ ok: false, field: 'ref', error: 'positive' });
    expect(fieldsFor({ mode: 'db', dir: 'fromDb', from: 'h' })).toEqual(['db', 'ref']);
  });
});

describe('pH', () => {
  it('dalle quattro grandezze', () => {
    expect(rows(run({ mode: 'ph' }))).toEqual({ ph: '3', poh: '11', h: '0,001 mol/L', oh: '1e-11 mol/L' });
    expect(rows(run({ mode: 'ph', from: 'ph' }, { ph: '7' }))['h']).toBe('1e-7 mol/L');
    expect(rows(run({ mode: 'ph', from: 'oh' }))['ph']).toBe('11');
    expect(rows(run({ mode: 'ph', from: 'poh' }))['ph']).toBe('12');
  });
  it('natura della soluzione e limiti', () => {
    const nature = (ph: string) => {
      const o = run({ mode: 'ph', from: 'ph' }, { ph });
      return o.ok ? o.nature : null;
    };
    expect([nature('2'), nature('7'), nature('9')]).toEqual(['acid', 'neutral', 'basic']);
    expect(run({ mode: 'ph' }, { h: '0' })).toEqual({ ok: false, field: 'h', error: 'positive' });
    expect(run({ mode: 'ph', from: 'ph' }, { ph: '20' })).toEqual({ ok: false, field: 'ph', error: 'range' });
  });
  it('formato nelle due lingue', () => {
    expect(show(3.5e-9, 'it')).toBe('3,5e-9');
    expect(show(1234.5, 'en')).toBe('1,234.5');
  });
});
