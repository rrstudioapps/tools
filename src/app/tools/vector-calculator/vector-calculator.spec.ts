// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  VectorError, add, angle, arrows, cross, cross2, dot, formatValue, formatVector, norm, parseInputs,
  parseVector, projection, relation, subtract, triple, unit,
} from './vector-calculator';

const code = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return e instanceof VectorError ? e.code : 'other';
  }
  return 'ok';
};

describe('vettori: lettura', () => {
  it('accetta spazi, punto e virgola, parentesi, frazioni e decimali', () => {
    expect(parseVector('(1; -2; 3/4)', 'it', 'A')).toEqual([1, -2, 0.75]);
    expect(parseVector('1,5 2', 'it', 'A')).toEqual([1.5, 2]);
    expect(parseVector('1, 2, 3', 'it', 'A')).toEqual([1, 2, 3]);
    expect(parseVector('1,2,3', 'en', 'A')).toEqual([1, 2, 3]);
    expect(parseVector('  ', 'it', 'A')).toBeNull();
  });

  it('rifiuta testi, dimensioni e valori fuori limite', () => {
    expect(code(() => parseVector('1 x', 'it', 'A'))).toBe('entry');
    expect(code(() => parseVector('1,2,3', 'it', 'A'))).toBe('dim');
    expect(code(() => parseVector('1', 'it', 'A'))).toBe('dim');
    expect(code(() => parseVector('1 2 3 4 5 6 7 8 9 10 11', 'it', 'A'))).toBe('dim');
    expect(code(() => parseVector('1 2000000000000', 'it', 'A'))).toBe('big');
  });

  it('A è obbligatorio e le dimensioni devono coincidere', () => {
    expect(code(() => parseInputs({ a: '', b: '1 2', c: '' }, 'it'))).toBe('empty');
    expect(code(() => parseInputs({ a: '1 2', b: '1 2 3', c: '' }, 'it'))).toBe('mismatch');
    expect(parseInputs({ a: '1 2', b: '', c: '' }, 'it')).toEqual({ a: [1, 2], b: null, c: null });
  });
});

describe('vettori: operazioni', () => {
  it('somma, differenza, modulo e prodotto scalare', () => {
    expect(add([1, 2, 3], [4, -5, 6])).toEqual([5, -3, 9]);
    expect(subtract([1, 2, 3], [4, -5, 6])).toEqual([-3, 7, -3]);
    expect(norm([3, 4])).toBe(5);
    expect(norm([1, 2, 2, 4])).toBe(5);
    expect(dot([1, 3, -5], [4, -2, -1])).toBe(3);
  });

  it('prodotto vettoriale e misto', () => {
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(cross([2, 3, 4], [5, 6, 7])).toEqual([-3, 6, -3]);
    expect(cross2([3, 1], [1, 2])).toBe(5);
    expect(triple([1, 0, 0], [0, 1, 0], [0, 0, 1])).toBe(1);
    expect(triple([1, 2, 3], [4, 5, 6], [7, 8, 9])).toBe(0);
  });

  it('azzera il rumore della virgola mobile', () => {
    expect(dot([0.1, 0.2, -0.3], [1, 1, 1])).toBe(0);
    expect(cross([0.1, 0.2, 0.3], [0.3, 0.6, 0.9])).toEqual([0, 0, 0]);
  });

  it('angolo, anche per vettori quasi paralleli o nulli', () => {
    expect(angle([1, 0], [0, 2])).toBeCloseTo(Math.PI / 2, 12);
    expect(angle([1, 1], [2, 2])).toBe(0);
    expect(angle([1, 0], [-3, 0])).toBeCloseTo(Math.PI, 12);
    expect(angle([1, 0], [1, 1e-8])).toBeCloseTo(1e-8, 15);
    expect(angle([0, 0], [1, 0])).toBeNull();
  });

  it('proiezione, versore e posizione reciproca', () => {
    expect(projection([3, 4], [10, 0])).toEqual({ scalar: 3, vector: [3, 0] });
    expect(projection([-3, 4], [2, 0])?.scalar).toBe(-3);
    expect(projection([1, 1], [0, 0])).toBeNull();
    expect(unit([0, 5])).toEqual([0, 1]);
    expect(unit([0, 0])).toBeNull();
    expect(relation([1, 2], [-2, 1])).toBe('perpendicular');
    expect(relation([1, 2], [2, 4])).toBe('parallel');
    expect(relation([1, 2], [-1, -2])).toBe('opposite');
    expect(relation([1, 2], [2, 1])).toBe('none');
    expect(relation([0, 0], [2, 1])).toBe('zero');
  });
});

describe('vettori: uscita', () => {
  it('scrive con la virgola in italiano e senza migliaia', () => {
    expect(formatValue(12345.5, 'it')).toBe('12345,5');
    expect(formatValue(12345.5, 'en')).toBe('12345.5');
    expect(formatValue(2e20, 'it')).toBe('2e20');
    expect(formatValue(1.5e-9, 'en')).toBe('1.5e-9');
    expect(formatVector([1.5, -2], 'it')).toBe('(1,5; -2)');
    expect(formatVector([1.5, -2], 'en')).toBe('(1.5, -2)');
  });

  it('disegna le frecce scalate, saltando i vettori nulli', () => {
    const out = arrows([
      { name: 'A', kind: 'a', v: [2, 0] },
      { name: 'B', kind: 'b', v: [0, 0] },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].path.startsWith('M160 160L290 160')).toBe(true);
    expect(arrows([{ name: 'A', kind: 'a', v: [0, 0] }])).toEqual([]);
  });
});
