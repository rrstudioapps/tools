// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseCsv, unparseCsv } from '../csv-json-converter/convert-io';
import {
  MAX_HISTORY, MAX_ROWS, addRow, commit, dedupe, deleteColumn, deleteRow, exportRows, filterRows, findReplace, moveColumn,
  redo, renameColumn, setCell, setHeader, sortRows, startHistory, toSheet, toggleHidden, trimCells, undo, type Sheet,
} from './csv-editor';

function sheet(matrix: string[][], header = true): Sheet {
  const s = toSheet(matrix, header);
  if ('error' in s) throw new Error(s.error);
  return s;
}
const base = (): Sheet => sheet([['nome', 'n'], ['Bea', '10'], ['anna', '9'], ['Carlo', ''], ['anna', '9']]);

describe('csv-editor', () => {
  it('legge intestazione, completa le righe corte e nomina le colonne vuote', () => {
    const s = sheet([['a', ''], ['1']]);
    expect(s.columns.map((c) => c.name)).toEqual(['a', 'col2']);
    expect(s.rows).toEqual([['1', '']]);
    expect(sheet([['x']], false).rows).toEqual([['x']]);
  });

  it('rifiuta file vuoti e troppo grandi', () => {
    expect(toSheet([], true)).toEqual({ error: 'empty' });
    expect(toSheet(Array.from({ length: MAX_ROWS + 1 }, () => ['a']), false)).toEqual({ error: 'tooManyRows' });
    expect(toSheet([Array<string>(201).fill('a')], false)).toEqual({ error: 'tooManyColumns' });
    expect(toSheet(Array.from({ length: 20_001 }, () => Array<string>(100).fill('')), false)).toEqual({ error: 'tooManyCells' });
  });

  it('riordina, rinomina, nasconde ed elimina colonne nell\'esportazione', () => {
    let s = renameColumn(base(), 0, 'Nome');
    s = moveColumn(s, 1, -1);
    expect(exportRows(s, { neutralize: false })[0]).toEqual(['n', 'Nome']);
    expect(moveColumn(s, 1, -1)).toBe(s);
    expect(exportRows(toggleHidden(s, 1), { neutralize: false })[1]).toEqual(['Bea']);
    expect(exportRows(deleteColumn(s, 0), { neutralize: false })[1]).toEqual(['10']);
  });

  it('filtra senza badare alle maiuscole', () => {
    expect(filterRows(base(), { 0: 'ANN' })).toEqual([1, 3]);
    expect(filterRows(base(), { 0: 'ann', 1: '10' })).toEqual([]);
    expect(filterRows(base(), {})).toEqual([0, 1, 2, 3]);
  });

  it('ordina i numeri per valore, con le vuote sempre in fondo', () => {
    expect(sortRows(base(), 1, 'asc').rows.map((r) => r[1])).toEqual(['9', '9', '10', '']);
    expect(sortRows(base(), 1, 'desc').rows.map((r) => r[1])).toEqual(['10', '9', '9', '']);
    expect(sortRows(sheet([['v'], ['b'], ['2,5'], ['-1'], ['A']]), 0, 'asc').rows.flat()).toEqual(['-1', '2,5', 'A', 'b']);
  });

  it('elimina i doppioni sulle colonne scelte', () => {
    expect(dedupe(base(), [0, 1]).removed).toBe(1);
    expect(dedupe(sheet([['a', 'b'], ['1', 'x'], ['1', 'y']]), [0]).sheet.rows).toEqual([['1', 'x']]);
    expect(dedupe(base(), []).removed).toBe(0);
  });

  it('trova e sostituisce testo letterale, anche con caratteri speciali', () => {
    const s = sheet([['a', 'b'], ['a.b A.B', 'axb']]);
    const r = findReplace(s, { find: 'a.b', replace: '$1', key: null, matchCase: false, wholeCell: false });
    expect(r.sheet.rows[0]).toEqual(['$1 $1', 'axb']);
    expect(r.changed).toBe(1);
    expect(findReplace(s, { find: 'A.B', replace: '', key: 0, matchCase: true, wholeCell: false }).sheet.rows[0][0]).toBe('a.b ');
    expect(findReplace(s, { find: 'ax', replace: 'y', key: null, matchCase: false, wholeCell: true }).changed).toBe(0);
    expect(findReplace(s, { find: '', replace: 'y', key: null, matchCase: false, wholeCell: false }).sheet).toBe(s);
  });

  it('pulisce gli spazi senza togliere gli a capo', () => {
    const r = trimCells(sheet([['a'], ['  x   y\t ']]));
    expect(r.sheet.rows[0][0]).toBe('x y');
    expect(trimCells(sheet([['a'], ['u\nv']])).changed).toBe(0);
  });

  it('modifica, aggiunge ed elimina righe', () => {
    let s = setCell(base(), 0, 1, '11');
    expect(s.rows[0][1]).toBe('11');
    expect(setCell(s, 0, 1, '11')).toBe(s);
    s = addRow(s);
    expect(s.rows.at(-1)).toEqual(['', '']);
    expect(deleteRow(s, 0).rows.length).toBe(4);
    expect(addRow(sheet([['a', 'b']])).rows).toEqual([['', '']]);
  });

  it('annulla e ripeti, con un numero massimo di passi', () => {
    const start = base();
    let h = commit(startHistory(start), addRow(start));
    expect(commit(h, h.present)).toBe(h);
    h = undo(h);
    expect(h.present).toBe(start);
    expect(redo(h).present.rows.length).toBe(5);
    expect(undo(h)).toBe(h);
    for (let i = 0; i < MAX_HISTORY + 5; i++) h = commit(h, addRow(h.present));
    expect(h.past.length).toBe(MAX_HISTORY);
  });

  it('protegge dalle formule solo se richiesto', () => {
    const s = sheet([['=1+1'], ['-5']], false);
    expect(exportRows(s, { neutralize: true })).toEqual([["'=1+1"], ['-5']]);
    expect(exportRows(s, { neutralize: false, indexes: [0] })).toEqual([['=1+1']]);
  });

  it('sposta la prima riga fra nomi e dati senza perdere nulla', () => {
    const s = base();
    const off = setHeader(s, false);
    expect(off.rows[0]).toEqual(['nome', 'n']);
    expect(off.columns.map((c) => c.name)).toEqual(['col1', 'col2']);
    expect(setHeader(off, true)).toEqual(s);
    expect(setHeader(s, true)).toBe(s);
  });

  it('fa il giro completo CSV con virgolette e a capo (RFC 4180)', async () => {
    const text = '"a","b"\r\n"x,y","dice ""ciao""\r\ndue"';
    const parsed = await parseCsv(text, 'auto');
    const s = sheet(parsed.rows);
    expect(s.rows[0]).toEqual(['x,y', 'dice "ciao"\r\ndue']);
    expect(await unparseCsv(exportRows(s, { neutralize: false }), ',', true)).toBe(text);
  });
});
