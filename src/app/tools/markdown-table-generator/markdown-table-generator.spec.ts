// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import {
  MAX_COLS, MAX_ROWS, addCol, addRow, displayWidth, emptyTable, escapeCell, importTable, parseDelimited, parseMarkdownTable, removeCol, removeRow,
  setAlign, setCell, toDelimited, toMarkdown, type MdTable,
} from './markdown-table-generator';

const sample: MdTable = {
  header: ['Nome', 'Qta', 'Note'],
  rows: [
    ['Mela', '3', 'rossa'],
    ['Banana', '12', ''],
  ],
  aligns: ['left', 'right', 'center'],
};

describe('displayWidth', () => {
  it('ASCII e accentate: 1 per carattere', () => {
    expect(displayWidth('Hello')).toBe(5);
    expect(displayWidth('città')).toBe(5);
    expect(displayWidth('')).toBe(0);
  });
  it('CJK, Hangul e forme a larghezza piena valgono 2', () => {
    expect(displayWidth('日本語')).toBe(6);
    expect(displayWidth('한국어')).toBe(6);
    expect(displayWidth('ＡＢ')).toBe(4);
    expect(displayWidth('a日')).toBe(3);
  });
  it('emoji valgono 2, anche con tono della pelle, bandiera o ZWJ', () => {
    expect(displayWidth('😀')).toBe(2);
    expect(displayWidth('👍🏽')).toBe(2);
    expect(displayWidth('🇮🇹')).toBe(2);
    expect(displayWidth('👨‍👩‍👧')).toBe(2);
    expect(displayWidth('1️⃣')).toBe(2);
  });
  it('segni combinanti non occupano spazio', () => {
    expect(displayWidth('é')).toBe(1);
  });
});

describe('toMarkdown', () => {
  it('colonne allineate con allineamento per colonna', () => {
    expect(toMarkdown(sample)).toBe(
      ['| Nome   | Qta | Note  |', '| ------ | --: | :---: |', '| Mela   |   3 | rossa |', '| Banana |  12 |       |'].join('\n'),
    );
  });
  it('righe tutte della stessa larghezza visiva, anche con CJK ed emoji', () => {
    const t: MdTable = { header: ['A', 'B'], rows: [['日本語', 'x'], ['ab', '😀']], aligns: ['left', 'left'] };
    const lines = toMarkdown(t).split('\n');
    expect(new Set(lines.map(displayWidth)).size).toBe(1);
  });
  it('versione compatta senza padding', () => {
    expect(toMarkdown(sample, false)).toBe(['| Nome | Qta | Note |', '| --- | --: | :-: |', '| Mela | 3 | rossa |', '| Banana | 12 |  |'].join('\n'));
  });
  it('escape di | e a capo', () => {
    expect(escapeCell('a|b')).toBe('a\\|b');
    expect(escapeCell('riga1\nriga2')).toBe('riga1<br>riga2');
    const t: MdTable = { header: ['x'], rows: [['a|b']], aligns: ['left'] };
    expect(toMarkdown(t, false)).toContain('a\\|b');
  });
  it('tabella vuota è comunque valida', () => {
    expect(toMarkdown(emptyTable(2, 0))).toBe(['|     |     |', '| --- | --- |'].join('\n'));
  });
  it('allineamento centrato su larghezza pari e dispari', () => {
    const t: MdTable = { header: ['abcd'], rows: [['x'], ['xy']], aligns: ['center'] };
    expect(toMarkdown(t).split('\n').slice(2)).toEqual(['|  x   |', '|  xy  |']);
  });
});

describe('importTable: Markdown', () => {
  it('ricostruisce intestazione, allineamenti e righe', () => {
    const r = importTable(toMarkdown(sample));
    expect(r.ok && r.format).toBe('markdown');
    expect(r.ok && r.table).toEqual(sample);
  });
  it('viaggio di andata e ritorno con pipe escapato', () => {
    const t: MdTable = { header: ['a|b', 'c'], rows: [['1|2', 'x']], aligns: ['left', 'left'] };
    const r = importTable(toMarkdown(t));
    expect(r.ok && r.table).toEqual(t);
  });
  it('senza pipe ai bordi e con testo prima e dopo', () => {
    const m = parseMarkdownTable('Titolo\n\nA | B\n:-- | --:\n1 | 2\n\nAltro testo');
    expect(m?.matrix).toEqual([['A', 'B'], ['1', '2']]);
    expect(m?.aligns).toEqual(['left', 'right']);
  });
  it('righe corte o lunghe si adattano alle colonne', () => {
    const r = importTable('| A | B |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |');
    expect(r.ok && r.table.rows).toEqual([['1', ''], ['1', '2']]);
  });
  it('senza riga di delimitazione non è Markdown', () => {
    expect(parseMarkdownTable('| A | B |\n| 1 | 2 |')).toBeNull();
  });
});

describe('importTable: CSV e TSV', () => {
  it('TSV incollato da Excel', () => {
    const r = importTable('Nome\tQta\nMela\t3\nPera\t5');
    expect(r.ok && r.format).toBe('tsv');
    expect(r.ok && r.table.header).toEqual(['Nome', 'Qta']);
    expect(r.ok && r.table.rows).toEqual([['Mela', '3'], ['Pera', '5']]);
  });
  it('CSV con virgole, punto e virgola e virgolette', () => {
    expect(parseDelimited('a,b\n1,2').format).toBe('csv');
    expect(parseDelimited('a;b\n1,5;2').matrix).toEqual([['a', 'b'], ['1,5', '2']]);
    expect(parseDelimited('a,b\n"x,y","he said ""hi"""').matrix[1]).toEqual(['x,y', 'he said "hi"']);
  });
  it('a capo dentro le virgolette diventa <br>; righe vuote e CRLF ignorati', () => {
    const r = importTable('a,b\r\n"riga1\nriga2",x\r\n\r\n');
    expect(r.ok && r.table.rows).toEqual([['riga1<br>riga2', 'x']]);
  });
  it('un carattere BOM iniziale non finisce nella cella', () => {
    const r = importTable('﻿a,b\n1,2');
    expect(r.ok && r.table.header).toEqual(['a', 'b']);
  });
  it('colonna singola', () => {
    const r = importTable('uno\ndue');
    expect(r.ok && r.table).toEqual({ header: ['uno'], rows: [['due']], aligns: ['left'] });
  });
  it('righe di lunghezza diversa si completano', () => {
    const r = importTable('a,b,c\n1,2');
    expect(r.ok && r.table.rows).toEqual([['1', '2', '']]);
  });
  it('limiti di righe e colonne', () => {
    const big = Array.from({ length: MAX_ROWS + 50 }, (_, i) => Array.from({ length: MAX_COLS + 5 }, () => String(i)).join(',')).join('\n');
    const r = importTable(big);
    expect(r.ok && r.truncated).toBe(true);
    expect(r.ok && r.table.rows.length).toBe(MAX_ROWS);
    expect(r.ok && r.table.header.length).toBe(MAX_COLS);
  });
});

describe('importTable: HTML', () => {
  it('tabella con thead, colspan, allineamento e <br>', () => {
    const html = `<table><thead><tr><th>Nome</th><th align="right">Qta</th></tr></thead>
      <tbody><tr><td>Mela
        rossa</td><td>3</td></tr><tr><td colspan="2">tot<br>ale</td></tr></tbody></table>`;
    const r = importTable(html);
    expect(r.ok && r.format).toBe('html');
    expect(r.ok && r.table.header).toEqual(['Nome', 'Qta']);
    expect(r.ok && r.table.aligns).toEqual(['left', 'right']);
    expect(r.ok && r.table.rows).toEqual([['Mela rossa', '3'], ['tot<br>ale', '']]);
  });
  it('gli script nell\'HTML non vengono eseguiti né copiati', () => {
    const r = importTable('<table><tr><td>a<script>window.__x = 1</script></td></tr></table>');
    expect((window as unknown as { __x?: number }).__x).toBeUndefined();
    expect(r.ok).toBe(true);
  });
});

describe('importTable: errori', () => {
  it('vuoto e troppo grande', () => {
    expect(importTable('  \n ')).toEqual({ ok: false, error: 'empty' });
    expect(importTable('a'.repeat(1_000_001))).toEqual({ ok: false, error: 'toolarge' });
  });
});

describe('esportazione CSV e TSV', () => {
  const t: MdTable = { header: ['a', 'b'], rows: [['x,y', 'say "hi"'], ['riga1<br>riga2', ' sp ']], aligns: ['left', 'left'] };
  it('CSV: virgolette dove servono e <br> come a capo', () => {
    expect(toDelimited(t, ',')).toBe('a,b\n"x,y","say ""hi"""\n"riga1\nriga2"," sp "');
  });
  it('punto e virgola e TSV', () => {
    expect(toDelimited(t, ';').split('\n')[1]).toBe('x,y;"say ""hi"""');
    expect(toDelimited(t, '\t').split('\n')[1]).toBe('x,y\t"say ""hi"""');
  });
  it('Markdown → CSV e ritorno', () => {
    const r = importTable('| A | B |\n|---|---|\n| 1 | 2 |');
    expect(r.ok && toDelimited(r.table, ',')).toBe('A,B\n1,2');
    const back = importTable('A,B\n1,2');
    expect(back.ok && toMarkdown(back.table)).toBe('| A   | B   |\n| --- | --- |\n| 1   | 2   |');
  });
});

describe('operazioni sulla griglia', () => {
  it('setCell: intestazione, corpo e indici fuori limite', () => {
    expect(setCell(sample, 0, 1, 'Q').header[1]).toBe('Q');
    expect(setCell(sample, 2, 2, 'zz').rows[1][2]).toBe('zz');
    expect(setCell(sample, 9, 0, 'x')).toBe(sample);
    expect(setCell(sample, 1, 9, 'x')).toBe(sample);
    expect(sample.rows[1][2]).toBe('');
  });
  it('aggiungi e togli righe', () => {
    expect(addRow(sample, 0).rows[0]).toEqual(['', '', '']);
    expect(addRow(sample, 2).rows.length).toBe(3);
    expect(removeRow(sample, 1).rows).toEqual([['Banana', '12', '']]);
    expect(removeRow(sample, 0)).toBe(sample);
    expect(addRow(emptyTable(2, MAX_ROWS), 1).rows.length).toBe(MAX_ROWS);
  });
  it('aggiungi e togli colonne, con allineamenti', () => {
    const a = addCol(sample, 0);
    expect(a.header).toEqual(['Nome', '', 'Qta', 'Note']);
    expect(a.aligns).toEqual(['left', 'left', 'right', 'center']);
    expect(a.rows[0]).toEqual(['Mela', '', '3', 'rossa']);
    expect(addCol(sample, -1).header[0]).toBe('');
    const r = removeCol(sample, 1);
    expect(r.header).toEqual(['Nome', 'Note']);
    expect(r.aligns).toEqual(['left', 'center']);
    expect(removeCol(emptyTable(1, 1), 0).header.length).toBe(1);
    expect(addCol(emptyTable(MAX_COLS, 1), 0).header.length).toBe(MAX_COLS);
  });
  it('allineamento per colonna', () => {
    expect(setAlign(sample, 0, 'right').aligns).toEqual(['right', 'right', 'center']);
    expect(setAlign(sample, 5, 'right')).toBe(sample);
  });
});
