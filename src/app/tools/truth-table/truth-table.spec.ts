// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  LogicError, classify, compare, format, minimize, parse, primeImplicants, productOfSums, rowsWhere, subexpressions, sumOfProducts,
  toCsv, truthValues, variables, type ErrorCode, type Implicant,
} from './truth-table';

const table = (src: string) => {
  const node = parse(src);
  return truthValues(node, variables(node)).map(Number).join('');
};
const code = (src: string): ErrorCode | 'ok' => {
  try {
    variables(parse(src));
    return 'ok';
  } catch (e) {
    return (e as LogicError).code;
  }
};

describe('operatori (righe 00 01 10 11)', () => {
  it('valori dei connettivi classici', () => {
    expect(table('A and B')).toBe('0001');
    expect(table('A or B')).toBe('0111');
    expect(table('A xor B')).toBe('0110');
    expect(table('A nand B')).toBe('1110');
    expect(table('A nor B')).toBe('1000');
    expect(table('A -> B')).toBe('1101');
    expect(table('A <-> B')).toBe('1001');
    expect(table('not A')).toBe('10');
  });
  it('simboli e parole si equivalgono', () => {
    for (const s of ['A && B', 'A & B', 'A ∧ B', 'A · B', 'A * B', 'A AND B']) expect(table(s)).toBe('0001');
    for (const s of ['!A', '~A', '¬A', "A'", 'non A']) expect(table(s)).toBe('10');
    for (const s of ['A => B', 'A → B', 'A implica B']) expect(table(s)).toBe('1101');
    for (const s of ['A == B', 'A ↔ B', 'A sse B', 'A xnor B']) expect(table(s)).toBe('1001');
    expect(table('A != B')).toBe('0110');
  });
  it('costanti', () => {
    expect(table('1')).toBe('1');
    expect(table('vero and falso')).toBe('0');
    expect(table("0'")).toBe('1');
  });
});

describe('precedenza', () => {
  const same = (a: string, b: string) => expect(compare(parse(a), parse(b)).different).toBe(0);
  it('not, and, xor, or, implicazione, doppia implicazione', () => {
    same('!A && B || C', '((!A) && B) || C');
    same('A or B xor C and D', 'A or (B xor (C and D))');
    same('A or B -> C', '(A or B) -> C');
    same('A -> B <-> C', '(A -> B) <-> C');
  });
  it("l'implicazione associa a destra", () => {
    same('A -> B -> C', 'A -> (B -> C)');
    expect(compare(parse('A -> B -> C'), parse('(A -> B) -> C')).different).toBeGreaterThan(0);
  });
});

describe('errori', () => {
  it('codici', () => {
    expect(code('   ')).toBe('empty');
    expect(code('A and')).toBe('end');
    expect(code('(A or B')).toBe('paren');
    expect(code('A)')).toBe('paren');
    expect(code('A B')).toBe('unexpected');
    expect(code('and A')).toBe('unexpected');
    expect(code('A # B')).toBe('char');
    expect(code('2A')).toBe('name');
    expect(code('a'.repeat(21))).toBe('name');
    expect(code('A'.repeat(501))).toBe('tooLong');
    expect(code('a|b|c|d|e|f|g|h|i|j|k')).toBe('vars');
    expect(code('a|b|c|d|e|f|g|h|i|j')).toBe('ok');
  });
  it('posizione del carattere sbagliato', () => {
    try {
      parse('A # B');
    } catch (e) {
      expect((e as LogicError).pos).toBe(3);
      expect((e as LogicError).token).toBe('#');
    }
  });
});

describe('variabili e testo', () => {
  it('ordine alfabetico e numerico', () => {
    expect(variables(parse('x10 or x2 or B'))).toEqual(['B', 'x2', 'x10']);
  });
  it('scrive nelle tre notazioni e si rilegge', () => {
    const src = '!(A or B) -> (C xor A) nand D';
    for (const n of ['logic', 'code', 'algebra'] as const) {
      expect(compare(parse(format(parse(src), n)), parse(src)).different).toBe(0);
    }
    expect(format(parse('not (A and not B)'), 'algebra')).toBe("(A · B')'");
  });
  it('le parentesi necessarie restano', () => {
    for (const src of ['(A -> B) -> C', '(A nand B) nand C', 'A nand (B nand C)', 'A and (B nand C)', '(A or B) and C']) {
      expect(compare(parse(format(parse(src), 'code')), parse(src)).different).toBe(0);
    }
  });
  it('sottoespressioni senza doppioni e senza la radice', () => {
    expect(subexpressions(parse('(A and B) or not (A and B)')).map((n) => format(n, 'logic'))).toEqual(['A ∧ B', '¬(A ∧ B)']);
  });
});

describe('Quine-McCluskey', () => {
  const evalTerms = (terms: readonly Implicant[], n: number) =>
    Array.from({ length: 1 << n }, (_, m) => terms.some((p) => (m & ~p.mask) === p.value));

  it('funzione ciclica Σm(0,1,2,5,6,7): sei implicanti primi, tre termini di due letterali', () => {
    const m = [0, 1, 2, 5, 6, 7];
    expect(primeImplicants(m, 3)).toHaveLength(6);
    const r = minimize(m, 3);
    expect(r.exact).toBe(true);
    expect(r.terms).toHaveLength(3);
    expect(evalTerms(r.terms, 3).flatMap((v, i) => (v ? [i] : []))).toEqual(m);
  });

  it('tutte le funzioni di 3 variabili: corrette e con il minimo numero di termini (forza bruta)', () => {
    for (let f = 0; f < 256; f++) {
      const on = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => (f >> i) & 1);
      const r = minimize(on, 3);
      expect(evalTerms(r.terms, 3).flatMap((v, i) => (v ? [i] : []))).toEqual(on);
      // minimo vero: la più piccola scelta di cubi interni alla funzione che la copre
      const cubes: number[] = [];
      for (let mask = 0; mask < 8; mask++) {
        for (let value = 0; value < 8; value++) {
          if (value & mask) continue;
          let set = 0;
          for (let x = 0; x < 8; x++) if ((x & ~mask) === value) set |= 1 << x;
          if ((set & f) === set) cubes.push(set);
        }
      }
      let reach = new Set([0]);
      let k = 0;
      while (!reach.has(f)) {
        reach = new Set([...reach].flatMap((s) => cubes.map((c) => s | c)));
        k++;
      }
      expect(r.terms).toHaveLength(k);
    }
  });

  it('casi a 6 variabili restano corretti', () => {
    for (const seed of [3, 7, 11]) {
      const on = Array.from({ length: 64 }, (_, i) => i).filter((i) => (((i + 1) * seed * 2654435761) >>> 7) & 1);
      const r = minimize(on, 6);
      expect(evalTerms(r.terms, 6).flatMap((v, i) => (v ? [i] : []))).toEqual(on);
    }
  });

  it('somma di prodotti e prodotto di somme', () => {
    const node = parse('(A and B) or (A and not B)');
    const vars = variables(node);
    const values = truthValues(node, vars);
    expect(sumOfProducts(minimize(rowsWhere(values, true), 2).terms, vars, 'logic')).toBe('A');
    expect(productOfSums(minimize(rowsWhere(values, false), 2).terms, vars, 'logic')).toBe('A');
    const xor = parse('A xor B');
    const xv = truthValues(xor, ['A', 'B']);
    expect(sumOfProducts(minimize(rowsWhere(xv, true), 2).terms, ['A', 'B'], 'algebra')).toBe("(A · B') + (A' · B)");
    expect(productOfSums(minimize(rowsWhere(xv, false), 2).terms, ['A', 'B'], 'code')).toBe('(!A || !B) && (A || B)');
  });

  it('funzioni costanti', () => {
    expect(sumOfProducts([], ['A'], 'logic')).toBe('0');
    expect(sumOfProducts(minimize([0, 1], 1).terms, ['A'], 'logic')).toBe('1');
    expect(productOfSums([], ['A'], 'logic')).toBe('1');
    expect(productOfSums(minimize([0, 1], 1).terms, ['A'], 'logic')).toBe('0');
  });
});

describe('classificazione ed equivalenza', () => {
  it('tautologia, contraddizione, soddisfacibile', () => {
    expect(classify([true, true])).toBe('tautology');
    expect(classify([false, false])).toBe('contradiction');
    expect(classify([true, false])).toBe('contingency');
  });
  it('leggi di De Morgan e contrapposizione', () => {
    expect(compare(parse('not (A and B)'), parse('not A or not B')).different).toBe(0);
    expect(compare(parse('A -> B'), parse('not B -> not A')).different).toBe(0);
  });
  it('controesempio con variabili diverse', () => {
    const r = compare(parse('A'), parse('A or B'));
    expect(r.vars).toEqual(['A', 'B']);
    expect(r.different).toBe(1);
    expect(r.example).toEqual({ values: [false, true], a: false, b: true });
  });
  it('troppe variabili tra le due', () => {
    expect(() => compare(parse('a|b|c|d|e|f'), parse('g|h|i|j|k'))).toThrow(LogicError);
  });
});

describe('CSV', () => {
  it('virgolette e separatore', () => {
    expect(toCsv(["A'", 'x"y'], [['0', '1']], ';')).toBe('"A\'";"x""y"\r\n"0";"1"\r\n');
  });
});
