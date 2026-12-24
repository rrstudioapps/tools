// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  CmsError, MAX_PARTS, joinTables, mergeTables, outputRows, partNames, splitByCount, splitByValue, toTable,
} from './csv-merge-split';

const a = toTable('a.csv', [['id', 'nome'], ['1', 'Ada'], ['2', 'Bo']], true);
const b = toTable('b.csv', [['nome', 'id', 'città'], ['Cy', '3', 'Roma']], true);

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    if (e instanceof CmsError) return e.code;
    throw e;
  }
  return '';
}

describe('csv-merge-split', () => {
  it('completa le righe corte e dà un nome alle colonne', () => {
    expect(toTable('x', [['a', ''], ['1']], true)).toEqual({ name: 'x', header: ['a', 'col2'], rows: [['1', '']] });
    expect(toTable('x', [['1', '2']], false)).toEqual({ name: 'x', header: ['col1', 'col2'], rows: [['1', '2']] });
    expect(code(() => toTable('x', [], true))).toBe('empty');
    expect(code(() => toTable('x', [Array<string>(501).fill('a')], true))).toBe('tooManyColumns');
  });

  it('unisce per nome di colonna, con la colonna del file', () => {
    const r = mergeTables([a, b], 'file');
    expect(r.header).toEqual(['file', 'id', 'nome', 'città']);
    expect(r.rows).toEqual([
      ['a.csv', '1', 'Ada', ''],
      ['a.csv', '2', 'Bo', ''],
      ['b.csv', '3', 'Cy', 'Roma'],
    ]);
    expect(r.mismatch).toBe(true);
    expect(mergeTables([a, a], null).mismatch).toBe(false);
  });

  it('non perde le colonne omonime e non sovrascrive una colonna col nome del file', () => {
    const d = toTable('d', [['id', 'id', 'file'], ['1', '2', 'x']], true);
    const r = mergeTables([d, d], 'file');
    expect(r.header).toEqual(['file_2', 'id', 'id', 'file']);
    expect(r.rows[0]).toEqual(['d', '1', '2', 'x']);
  });

  it('divide per numero di righe', () => {
    const rows = Array.from({ length: 21 }, (_, i) => [String(i)]);
    const parts = splitByCount(rows, 2);
    expect(parts.length).toBe(11);
    expect(parts[0].label).toBe('01');
    expect(parts[10].rows).toEqual([['20']]);
    expect(code(() => splitByCount(rows, 0))).toBe('badCount');
    expect(code(() => splitByCount(rows, 1.5))).toBe('badCount');
    expect(code(() => splitByCount([], 1))).toBe('empty');
    expect(code(() => splitByCount(Array.from({ length: MAX_PARTS + 1 }, () => ['a']), 1))).toBe('tooManyParts');
  });

  it('divide per valore di colonna', () => {
    const parts = splitByValue([['b', '1'], ['a', '2'], ['b', '3'], ['', '4']], 0);
    expect(parts.map((p) => [p.label, p.rows.length])).toEqual([['b', 2], ['a', 1], ['', 1]]);
    expect(code(() => splitByValue(Array.from({ length: MAX_PARTS + 1 }, (_, i) => [String(i)]), 0))).toBe('tooManyParts');
  });

  it('crea nomi di file sicuri e unici', () => {
    expect(partNames(['Roma', 'roma', 'a/b', '', '..'], 'd', 'vuoto')).toEqual([
      'd-Roma.csv', 'd-roma_2.csv', 'd-a_b.csv', 'd-vuoto.csv', 'd-vuoto_2.csv',
    ]);
  });

  const people = toTable('p', [['id', 'nome'], ['1', 'Ada'], ['2', 'Bo'], ['', 'Zed']], true);
  const orders = toTable('o', [['cliente', 'nome'], ['1', 'penna'], ['1', 'libro'], ['9', 'x'], ['', 'y']], true);

  it('join inner e left, con chiavi ripetute e colonne omonime', () => {
    const inner = joinTables(people, orders, { leftKey: 0, rightKey: 0, type: 'inner', loose: false });
    expect(inner.header).toEqual(['id', 'nome', 'nome_2']);
    expect(inner.rows).toEqual([['1', 'Ada', 'penna'], ['1', 'Ada', 'libro']]);
    expect(inner.unmatched).toBe(2);
    const left = joinTables(people, orders, { leftKey: 0, rightKey: 0, type: 'left', loose: false });
    expect(left.rows.slice(2)).toEqual([['2', 'Bo', ''], ['', 'Zed', '']]);
  });

  it('join che ignora spazi e maiuscole solo se richiesto', () => {
    const l = toTable('l', [['k'], [' AB ']], true);
    const r = toTable('r', [['k', 'v'], ['ab', '1']], true);
    expect(joinTables(l, r, { leftKey: 0, rightKey: 0, type: 'inner', loose: false }).rows).toEqual([]);
    expect(joinTables(l, r, { leftKey: 0, rightKey: 0, type: 'inner', loose: true }).rows).toEqual([[' AB ', '1']]);
  });

  it('ferma un join che esploderebbe', () => {
    const big = toTable('b', Array.from({ length: 1000 }, () => ['k', 'v']), false);
    expect(code(() => joinTables(big, big, { leftKey: 0, rightKey: 0, type: 'inner', loose: false }))).toBe('tooManyRows');
  });

  it('scrive intestazione e neutralizza le formule', () => {
    expect(outputRows(['=a'], [['@x'], ['-2']], { header: true, neutralize: true })).toEqual([["'=a"], ["'@x"], ['-2']]);
    expect(outputRows(['a'], [['=1']], { header: false, neutralize: false })).toEqual([['=1']]);
  });
});
