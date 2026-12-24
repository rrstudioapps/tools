// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { exerciseKey, gcd, hasBorrow, hasCarry, parseInteger, simplify, timesTable, worksheet, type Exercise, type Options } from './math-worksheets';

const base: Options = {
  ops: ['add'], a: { min: 0, max: 20 }, b: { min: 0, max: 20 }, carry: 'any', remainder: false, sameDen: true, maxDen: 10, count: 40, seed: 7,
};
const run = (o: Partial<Options>) => worksheet({ ...base, ...o });
const ints = (list: Exercise[]) => list.filter((e) => e.op !== 'frac') as Extract<Exercise, { a: number }>[];
const distinct = (list: Exercise[]) => new Set(list.map(exerciseKey)).size;

describe('riporto e prestito', () => {
  it('riconosce i riporti', () => {
    expect([hasCarry(12, 13), hasCarry(8, 5), hasCarry(95, 4), hasCarry(91, 10), hasCarry(0, 0)]).toEqual([false, true, false, true, false]);
  });
  it('riconosce i prestiti', () => {
    expect([hasBorrow(58, 23), hasBorrow(52, 27), hasBorrow(100, 1), hasBorrow(9, 9)]).toEqual([false, true, true, false]);
  });
});

describe('scheda', () => {
  it('è identica con lo stesso seme e diversa con un altro', () => {
    expect(run({})).toEqual(run({}));
    expect(run({ seed: 8 }).exercises).not.toEqual(run({}).exercises);
  });

  it('rispetta il riporto richiesto e non ripete', () => {
    for (const carry of ['with', 'without'] as const) {
      const w = run({ carry });
      expect(w.exercises).toHaveLength(40);
      expect(distinct(w.exercises)).toBe(40);
      expect(ints(w.exercises).every((e) => hasCarry(e.a, e.b) === (carry === 'with') && e.result === e.a + e.b)).toBe(true);
    }
  });

  it('le sottrazioni non vanno sotto zero', () => {
    const w = run({ ops: ['sub'], carry: 'with', a: { min: 10, max: 99 }, b: { min: 10, max: 99 } });
    expect(ints(w.exercises).every((e) => e.result >= 0 && hasBorrow(e.a, e.b))).toBe(true);
  });

  it('usa tutti gli esercizi possibili prima di ripetere', () => {
    const w = run({ ops: ['mul'], a: { min: 1, max: 3 }, b: { min: 1, max: 3 }, count: 10 });
    expect(w.repeated).toBe(true);
    expect(distinct(w.exercises.slice(0, 6))).toBe(6);
    expect(distinct(w.exercises)).toBe(6);
  });

  it('divisioni esatte e con resto', () => {
    const range = { a: { min: 1, max: 10 }, b: { min: 2, max: 9 } };
    const exact = run({ ops: ['div'], ...range });
    expect(ints(exact.exercises).every((e) => e.op === 'div' && e.rest === 0 && e.a === e.result * e.b)).toBe(true);
    const rest = run({ ops: ['div'], remainder: true, ...range });
    expect(ints(rest.exercises).every((e) => e.op === 'div' && e.rest < e.b && e.a === e.result * e.b + e.rest)).toBe(true);
    expect(ints(rest.exercises).some((e) => e.op === 'div' && e.rest > 0)).toBe(true);
  });

  it('segnala gli intervalli senza esercizi', () => {
    expect(run({ ops: ['div'], b: { min: 0, max: 0 } })).toEqual({ exercises: [], repeated: false, empty: ['div'] });
    const w = run({ ops: ['add', 'div'], b: { min: 0, max: 0 }, count: 12 });
    expect(w.empty).toEqual(['div']);
    expect(w.exercises).toHaveLength(12);
    const last = run({ ops: ['add', 'div'], a: { min: 0, max: 4 }, b: { min: 0, max: 0 }, count: 9 });
    expect(last.exercises).toHaveLength(9);
  });

  it('divide la scheda fra le operazioni', () => {
    const w = run({ ops: ['add', 'sub', 'mul'], count: 30 });
    for (const op of ['add', 'sub', 'mul']) expect(w.exercises.filter((e) => e.op === op)).toHaveLength(10);
  });

  it('regge intervalli grandi', () => {
    const w = run({ carry: 'without', a: { min: 1000, max: 9999 }, b: { min: 1000, max: 9999 }, count: 100 });
    expect(w.exercises).toHaveLength(100);
    expect(distinct(w.exercises)).toBe(100);
    expect(ints(w.exercises).every((e) => !hasCarry(e.a, e.b))).toBe(true);
  });
});

describe('frazioni', () => {
  it('semplifica', () => {
    expect(gcd(12, 18)).toBe(6);
    expect(simplify(6, 8)).toEqual({ n: 3, d: 4 });
    expect(simplify(8, 4)).toEqual({ n: 2, d: 1 });
  });

  it('risultati corretti, ridotti e positivi', () => {
    for (const sameDen of [true, false]) {
      const w = run({ ops: ['frac'], sameDen, count: 60 });
      expect(w.exercises).toHaveLength(60);
      for (const e of w.exercises) {
        if (e.op !== 'frac') throw new Error('tipo');
        expect(e.x.d === e.y.d).toBe(sameDen);
        const value = e.x.n / e.x.d + (e.sign === '+' ? 1 : -1) * (e.y.n / e.y.d);
        expect(e.result.n / e.result.d).toBeCloseTo(value, 10);
        expect(e.result.n).toBeGreaterThan(0);
        expect(gcd(e.result.n, e.result.d)).toBe(1);
      }
    }
  });
});

describe('tavola e campi', () => {
  it('tavola pitagorica', () => {
    const t = timesTable(10);
    expect([t.length, t[6][7], t[9][9]]).toEqual([10, 56, 100]);
  });
  it('legge gli interi', () => {
    expect([parseInteger(' 12 ', 0, 99), parseInteger('1,5', 0, 99), parseInteger('-1', 0, 99), parseInteger('100', 0, 99), parseInteger('', 0, 9)]).toEqual([12, null, null, null, null]);
  });
});
