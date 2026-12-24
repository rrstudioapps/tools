// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { LogicError, sumOfProducts } from '../truth-table/truth-table';
import {
  InputError, cellsFromExpression, cellsFromTerms, cellsFromText, cellsToText, covers, emptyCells, groupCells, layout,
  minimizeWithDontCares, nextValue, parseNames, parseTerms, solve, type Value,
} from './karnaugh-map';
import { KMP_DICTIONARIES } from './karnaugh-map.i18n';

/** La somma dei gruppi vale 1 sugli 1 e 0 sugli 0; il prodotto di somme il contrario sui gruppi. */
function equivalent(cells: Value[], n: number): boolean {
  const s = solve(cells, n);
  return cells.every((v, m) => v === 'x' || (s.sop.some((p) => covers(p, m)) === (v === '1') && s.pos.some((p) => covers(p, m)) === (v === '0')));
}

describe('disposizione', () => {
  it('usa il codice Gray e la prima variabile come bit alto', () => {
    const l = layout(['A', 'B', 'C', 'D']);
    expect(l.colCodes).toEqual(['00', '01', '11', '10']);
    expect(l.maps[0].rows.map((r) => r.cells)).toEqual([[0, 1, 3, 2], [4, 5, 7, 6], [12, 13, 15, 14], [8, 9, 11, 10]]);
    expect(layout(['A', 'B']).maps[0].rows.map((r) => r.cells)).toEqual([[0, 1], [2, 3]]);
    expect(layout(['A', 'B', 'C']).maps[0].rows[1].cells).toEqual([4, 5, 7, 6]);
    const five = layout(['A', 'B', 'C', 'D', 'E']);
    expect(five.planeVar).toBe('A');
    expect(five.maps[1].rows[0].cells).toEqual([16, 17, 19, 18]);
    expect(five.maps.flatMap((m) => m.rows.flatMap((r) => r.cells)).sort((a, b) => a - b)).toEqual(Array.from({ length: 32 }, (_, i) => i));
  });
});

describe('minimizzazione', () => {
  const vars = ['A', 'B', 'C', 'D'];
  it('esempio classico con indifferenti', () => {
    // f = Σm(4,8,10,11,12,15) + d(9,14): minimo di tre termini
    const terms = minimizeWithDontCares([4, 8, 10, 11, 12, 15], [9, 14], 4);
    expect(terms.length).toBe(3);
    expect(sumOfProducts(terms, vars, 'algebra').split(' + ').length).toBe(3);
  });
  it('costanti', () => {
    expect(minimizeWithDontCares([], [1], 2)).toEqual([]);
    expect(minimizeWithDontCares([0], [1, 2, 3], 2)).toEqual([{ value: 0, mask: 3 }]);
    expect(groupCells({ value: 0, mask: 3 }, 2)).toEqual([0, 1, 2, 3]);
  });
  it('è equivalente e minima per tutte le funzioni di 3 variabili con indifferenti', () => {
    const cubes: { cells: number; literals: number }[] = [];
    for (let mask = 0; mask < 8; mask++) {
      for (let value = 0; value < 8; value++) {
        if (value & mask) continue;
        let cells = 0;
        for (let m = 0; m < 8; m++) if ((m & ~mask) === value) cells |= 1 << m;
        cubes.push({ cells, literals: 3 - [1, 2, 4].filter((b) => mask & b).length });
      }
    }
    // per ogni insieme di caselle ottenibile: il costo minimo (termini * 100 + letterali), fino a 4 termini
    const cost = new Map<number, number>([[0, 0]]);
    let frontier: [number, number][] = [[0, 0]];
    for (let k = 1; k <= 4; k++) {
      const next = new Map<number, number>();
      for (const [cells, c] of frontier) {
        for (const q of cubes) {
          const u = cells | q.cells;
          const v = c + 100 + q.literals;
          if (v < (next.get(u) ?? Infinity)) next.set(u, v);
        }
      }
      frontier = [...next];
      for (const [u, v] of next) if (v < (cost.get(u) ?? Infinity)) cost.set(u, v);
    }
    const reachable = [...cost];
    const wrong: string[] = [];
    for (let code = 0; code < 3 ** 8; code++) {
      let rest = code;
      let on = 0;
      let dc = 0;
      for (let m = 0; m < 8; m++) {
        if (rest % 3 === 1) on |= 1 << m;
        if (rest % 3 === 2) dc |= 1 << m;
        rest = Math.floor(rest / 3);
      }
      let expected = Infinity;
      for (const [cells, c] of reachable) if ((cells & on) === on && (cells & ~(on | dc)) === 0 && c < expected) expected = c;
      const list = (bits: number): number[] => [0, 1, 2, 3, 4, 5, 6, 7].filter((m) => bits & (1 << m));
      const got = minimizeWithDontCares(list(on), list(dc), 3);
      const literals = got.reduce((s, p) => s + 3 - [1, 2, 4].filter((b) => p.mask & b).length, 0);
      const covered = got.reduce((s, p) => s | cubes.find((q) => q.cells === groupCells(p, 3).reduce((a, m) => a | (1 << m), 0))!.cells, 0);
      if (got.length * 100 + literals !== expected || (covered & on) !== on || (covered & ~(on | dc)) !== 0) wrong.push(`${on}/${dc}`);
    }
    expect(wrong).toEqual([]);
  });
  it('resta equivalente con 4 e 5 variabili', () => {
    let seed = 12345;
    const random = (): number => (seed = (seed * 48271) % 2147483647);
    for (const n of [4, 5]) {
      for (let t = 0; t < 60; t++) {
        const cells = emptyCells(n).map(() => (['0', '1', '1', '0', 'x'] as const)[random() % 5]);
        expect(equivalent(cells, n)).toBe(true);
      }
    }
  });
});

describe('ingressi', () => {
  it('mintermini e intervalli', () => {
    expect(parseTerms('7, 0 2 - 4', 3)).toEqual([0, 2, 3, 4, 7]);
    expect(cellsToText(cellsFromTerms('1,3', '0', 2))).toBe('x101');
    for (const [text, code] of [['8', 'range'], ['a', 'number'], ['3-1', 'range']]) {
      expect(() => parseTerms(text, 3)).toThrow(expect.objectContaining({ code }));
    }
    expect(() => cellsFromTerms('1', '1', 2)).toThrow(InputError);
  });
  it('espressioni', () => {
    expect(cellsFromExpression("A B' + C".replace(' ', '·'))).toEqual({ names: ['A', 'B', 'C'], cells: [...'01011101'] });
    expect(cellsFromExpression('!x').names).toEqual(['x', 'A']);
    expect(() => cellsFromExpression('a&b&c&d&e&f')).toThrow(InputError);
    expect(() => cellsFromExpression('A +')).toThrow(LogicError);
  });
  it('nomi, valori e testo delle caselle', () => {
    expect(parseNames('x1, x2', 2)).toEqual(['x1', 'x2']);
    for (const bad of ['A', 'A A', 'A 1b']) expect(() => parseNames(bad, 2)).toThrow(InputError);
    expect((['0', '1', 'x'] as const).map(nextValue)).toEqual(['1', 'x', '0']);
    expect(cellsFromText('01x1')).toEqual(['0', '1', 'x', '1']);
    for (const bad of ['', '01', '012x', '0'.repeat(64)]) expect(cellsFromText(bad)).toBeNull();
  });
  it('le due lingue hanno le stesse chiavi', () => {
    expect(Object.keys(KMP_DICTIONARIES.en).sort()).toEqual(Object.keys(KMP_DICTIONARIES.it).sort());
  });
});
