// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_COL_KEYS, PivotError, canPercent, csvNumber, detectConvention, distinctValues, isNumericColumn, parseNumber, pivot,
  toCsv, toPercent, toTable, type PivotConfig,
} from './pivot-table';

const table = toTable(
  [
    ['Regione', 'Anno', 'Importo'],
    ['Nord', '2025', '10'],
    ['Nord', '2025', '20'],
    ['Nord', '2026', '60'],
    ['Sud', '2025', '5'],
    ['Sud', '2026', ''],
    ['Sud', '2026', 'n.d.'],
  ],
  true,
);
const cfg = (over: Partial<PivotConfig> = {}): PivotConfig => ({
  rows: [0], col: 1, value: 2, agg: 'sum', filter: null, sort: 'label-asc', convention: 'it', ...over,
});

describe('tabella', () => {
  it('nomina le colonne vuote o ripetute e pareggia le righe', () => {
    const t = toTable([['a', 'a', ''], ['1']], true);
    expect(t.columns).toEqual(['a', 'a (2)', '#3']);
    expect(t.rows).toEqual([['1', '', '']]);
    expect(toTable([['x', 'y']], false).columns).toEqual(['#1', '#2']);
  });
  it('rifiuta una tabella senza dati', () => {
    expect(() => toTable([['a', 'b']], true)).toThrow(PivotError);
    expect(() => toTable([], true)).toThrow(PivotError);
  });
});

describe('numeri', () => {
  it('riconosce la convenzione dai casi non ambigui', () => {
    expect(detectConvention(['1.234,50', '7'], 'en')).toBe('it');
    expect(detectConvention(['1,234.50'], 'it')).toBe('en');
    expect(detectConvention(['2.5', '10'], 'it')).toBe('en');
    expect(detectConvention(['1.234.567'], 'en')).toBe('it');
    expect(detectConvention(['1.234', 'abc'], 'en')).toBe('en');
  });
  it('legge valuta e percentuale', () => {
    expect(parseNumber('€ 1.234,50', 'it')).toBe(1234.5);
    expect(parseNumber('$1,234.50', 'en')).toBe(1234.5);
    expect(parseNumber('', 'it')).toBeNull();
    expect(parseNumber('n.d.', 'it')).toBeNull();
  });
  it('distingue le colonne numeriche', () => {
    expect(isNumericColumn(table, 2, 'it')).toBe(true);
    expect(isNumericColumn(table, 0, 'it')).toBe(false);
  });
});

describe('pivot', () => {
  it('somma con totali di riga, colonna e generale', () => {
    const r = pivot(table, cfg());
    expect(r.rowKeys).toEqual([['Nord'], ['Sud']]);
    expect(r.colKeys).toEqual(['2025', '2026']);
    expect(r.cells).toEqual([[30, 60], [5, null]]);
    expect(r.rowTotals).toEqual([90, 5]);
    expect(r.colTotals).toEqual([35, 60]);
    expect(r.grand).toBe(95);
    expect(r.records).toBe(6);
    expect(r.ignored).toBe(1);
  });
  it('la media totale non è la media delle medie', () => {
    const r = pivot(table, cfg({ agg: 'avg' }));
    expect(r.cells[0]).toEqual([15, 60]);
    expect(r.rowTotals[0]).toBe(30);
    expect(r.grand).toBe(95 / 4);
  });
  it('conta, minimo, massimo e distinti', () => {
    expect(pivot(table, cfg({ agg: 'count' })).rowTotals).toEqual([3, 2]);
    expect(pivot(table, cfg({ value: null })).rowTotals).toEqual([3, 3]);
    expect(pivot(table, cfg({ agg: 'min' })).rowTotals).toEqual([10, 5]);
    expect(pivot(table, cfg({ agg: 'max' })).grand).toBe(60);
    const d = pivot(table, cfg({ value: 1, agg: 'distinct', col: null }));
    expect(d.rowTotals).toEqual([2, 2]);
    expect(d.grand).toBe(2);
  });
  it('somma i decimali senza errori di virgola mobile', () => {
    const t = toTable([['k', 'v'], ['a', '0,1'], ['a', '0,2']], true);
    expect(pivot(t, cfg({ col: null, value: 1 })).grand).toBe(0.3);
  });
  it('filtra, ordina per totale e usa due campi di riga', () => {
    const f = pivot(table, cfg({ filter: { field: 1, excluded: new Set(['2025']) }, col: null }));
    expect(f.rowTotals).toEqual([60, null]);
    expect(pivot(table, cfg({ sort: 'value-asc' })).rowKeys[0]).toEqual(['Sud']);
    expect(pivot(table, cfg({ sort: 'label-desc' })).rowKeys[0]).toEqual(['Sud']);
    expect(pivot(table, cfg({ rows: [0, 1], col: null })).rowKeys).toEqual([['Nord', '2025'], ['Nord', '2026'], ['Sud', '2025'], ['Sud', '2026']]);
    expect(distinctValues(table, 1)).toEqual(['2025', '2026']);
  });
  it('limita le colonne', () => {
    const t = toTable([['k'], ...Array.from({ length: MAX_COL_KEYS + 1 }, (_, i) => [String(i)])], true);
    expect(() => pivot(t, cfg({ col: 0, value: null }))).toThrow('colkeys');
  });
});

describe('percentuali e CSV', () => {
  it('di riga, di colonna e sul totale', () => {
    const r = pivot(table, cfg());
    expect(toPercent(r, 'row').cells[0][0]).toBeCloseTo(100 / 3);
    expect(toPercent(r, 'row').rowTotals).toEqual([100, 100]);
    expect(toPercent(r, 'col').cells[1][0]).toBeCloseTo(100 / 7);
    expect(toPercent(r, 'col').colTotals).toEqual([100, 100]);
    expect(toPercent(r, 'total').grand).toBe(100);
    expect(toPercent(r, 'total').cells[1][1]).toBeNull();
    expect(toPercent(r, 'none')).toBe(r);
    expect(canPercent('avg')).toBe(false);
  });
  it('quota i separatori e rende innocue le formule, non i numeri negativi', () => {
    expect(toCsv([['a;b', '=1+1', '-3,5', 'x"y']], ';')).toBe('"a;b";\'=1+1;-3,5;"x""y"');
    expect(csvNumber(1234.5, 'it')).toBe('1234,5');
    expect(csvNumber(100 / 3, 'en', 2)).toBe('33.33');
  });
});
