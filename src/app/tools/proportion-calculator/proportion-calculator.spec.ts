// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { compoundRule, ruleOfThree, solveProportion, splitProportionally, type Factor } from './proportion-calculator';

const x = (r: ReturnType<typeof solveProportion>) => (r.ok ? r.value.x : r.error);

describe('proporzione a:b = c:d', () => {
  it('trova ciascuno dei quattro termini', () => {
    expect(x(solveProportion({ a: '', b: '3', c: '10', d: '15' }, 'it'))).toBe(2);
    expect(x(solveProportion({ a: '2', b: '', c: '10', d: '15' }, 'it'))).toBe(3);
    expect(x(solveProportion({ a: '2', b: '3', c: '', d: '15' }, 'it'))).toBe(10);
    expect(x(solveProportion({ a: '2', b: '3', c: '10', d: '' }, 'it'))).toBe(15);
  });
  it('accetta la virgola italiana e il punto inglese', () => {
    expect(x(solveProportion({ a: '1,5', b: '3', c: '2', d: '' }, 'it'))).toBe(4);
    expect(x(solveProportion({ a: '1.5', b: '3', c: '2', d: '' }, 'en'))).toBe(4);
  });
  it('rifiuta vuoti, testo e divisioni per zero', () => {
    expect(x(solveProportion({ a: '1', b: '2', c: '3', d: '4' }, 'it'))).toBe('oneEmpty');
    expect(x(solveProportion({ a: '1', b: '', c: '', d: '4' }, 'it'))).toBe('oneEmpty');
    expect(x(solveProportion({ a: 'x', b: '2', c: '3', d: '' }, 'it'))).toBe('number');
    expect(x(solveProportion({ a: '0', b: '2', c: '3', d: '' }, 'it'))).toBe('zero');
    expect(x(solveProportion({ a: '1', b: '0', c: '3', d: '' }, 'it'))).toBe('zero');
    expect(x(solveProportion({ a: '0', b: '', c: '3', d: '4' }, 'it'))).toBe('zero');
  });
});

describe('regola del tre', () => {
  it('diretta e inversa', () => {
    const d = ruleOfThree('3', '12', '5', false, 'it');
    expect(d.ok && d.value.x).toBe(20);
    const i = ruleOfThree('4', '6', '8', true, 'it');
    expect(i.ok && i.value.x).toBe(3);
  });
  it('rifiuta mancanti e zero', () => {
    expect(ruleOfThree('', '1', '2', false, 'it')).toMatchObject({ ok: false, error: 'missing' });
    expect(ruleOfThree('0', '1', '2', false, 'it')).toMatchObject({ ok: false, error: 'zero' });
    expect(ruleOfThree('1', '1', '0', true, 'it')).toMatchObject({ ok: false, error: 'zero' });
  });
});

describe('regola del tre composta', () => {
  const f = (from: string, to: string, inverse: boolean): Factor => ({ name: '', from, to, inverse });
  it('6 operai, 8 ore, 10 giorni → 4 operai, 10 ore: 12 giorni', () => {
    const r = compoundRule('10', [f('6', '4', true), f('8', '10', true)], 'it');
    expect(r.ok && r.value.x).toBe(12);
  });
  it('mescola dirette e inverse', () => {
    const r = compoundRule('100', [f('2', '4', false), f('5', '10', true)], 'it');
    expect(r.ok && r.value.x).toBe(100);
  });
  it('segnala la riga sbagliata', () => {
    expect(compoundRule('10', [f('1', '2', false), f('0', '2', false)], 'it')).toMatchObject({ error: 'positive', line: 2 });
    expect(compoundRule('10', [f('1', '', false)], 'it')).toMatchObject({ error: 'missing', line: 1 });
    expect(compoundRule('10', Array.from({ length: 9 }, () => f('1', '1', false)), 'it')).toMatchObject({ error: 'tooMany' });
  });
});

describe('riparto proporzionale', () => {
  const cents = (r: ReturnType<typeof splitProportionally>) => (r.ok ? r.value.rows.map((row) => row.cents) : r.error);
  it('diretto, con nomi', () => {
    const r = splitProportionally('1000', 'Anna 2\nBruno; 3\n\nCarla De Rossi: 5', false, 'it');
    expect(cents(r)).toEqual([20000, 30000, 50000]);
    expect(r.ok && r.value.rows.map((row) => row.name)).toEqual(['Anna', 'Bruno', 'Carla De Rossi']);
  });
  it('inverso: proporzionale ai reciproci', () => {
    // 1/2 : 1/3 : 1/6 = 3 : 2 : 1
    expect(cents(splitProportionally('600', '2\n3\n6', true, 'it'))).toEqual([30000, 20000, 10000]);
  });
  it('distribuisce i centesimi avanzati senza perderne', () => {
    expect(cents(splitProportionally('100', '1\n1\n1', false, 'it'))).toEqual([3334, 3333, 3333]);
    expect(cents(splitProportionally('0,05', '1\n1\n1', false, 'it'))).toEqual([2, 2, 1]);
  });
  it('accetta quote decimali', () => {
    expect(cents(splitProportionally('10', '1,5\n0,5', false, 'it'))).toEqual([750, 250]);
  });
  it('rifiuta totale e quote non valide', () => {
    expect(cents(splitProportionally('1,005', '1', false, 'it'))).toBe('total');
    expect(cents(splitProportionally('-1', '1', false, 'it'))).toBe('total');
    expect(cents(splitProportionally('900000000000,005', '1', false, 'it'))).toBe('total');
    expect(cents(splitProportionally('10', '  ', false, 'it'))).toBe('rows');
    expect(splitProportionally('10', '1\nAnna', false, 'it')).toMatchObject({ error: 'rows', line: 2 });
    expect(cents(splitProportionally('10', '0', false, 'it'))).toBe('positive');
    expect(cents(splitProportionally('10', Array(101).fill('1').join('\n'), false, 'it'))).toBe('tooMany');
  });
});
