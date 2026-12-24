// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  FixedError, decodeBytes, encodeText, layoutFromJson, layoutToJson, layoutWidth, mapRecords, parseFixed, proposeColumns, ruler,
  splitLines, unpad, validateLayout, writeFixed, type Column,
} from './fixed-width-converter';
import { FXW_DICTIONARIES } from './fixed-width-converter.i18n';

const col = (name: string, start: number, length: number, align: Column['align'] = 'left', pad = ' '): Column => ({ name, start, length, align, pad });
const layout = [col('nome', 1, 8), col('qta', 10, 4, 'right', '0')];

describe('tracciato', () => {
  it('controlla nomi, posizioni e sovrapposizioni', () => {
    expect(validateLayout(layout)).toEqual([]);
    expect(validateLayout([])[0].code).toBe('empty');
    expect(validateLayout([col('a', 1, 5), col('b', 5, 2)])).toEqual([{ index: 1, code: 'overlap' }]);
    expect(validateLayout([col('a', 0, 5), col('a', 6, 0, 'left', 'xx')]).map((e) => e.code)).toEqual(['start', 'name', 'length', 'pad']);
    expect(validateLayout([col('a', Number.NaN, 1)])[0].code).toBe('start');
  });
  it('va in JSON e torna', () => {
    expect(layoutFromJson(layoutToJson(layout))).toEqual(layout);
    expect(layoutFromJson('[{"name":"a","length":3},{"name":"b","length":2}]')[1].start).toBe(4);
    for (const bad of ['', '{}', '[]', '[{"name":"a"}]', 'null']) expect(() => layoutFromJson(bad)).toThrow(FixedError);
  });
});

describe('lettura', () => {
  it('estrae i campi e segnala righe corte, lunghe e testo fuori colonna', () => {
    const r = parseFixed(['Mele     0012', 'Pere', 'Uva     x0003 extra', 'Kiwi     0000   '], layout, true);
    expect(r.rows).toEqual([['Mele', '12'], ['Pere', ''], ['Uva', '3'], ['Kiwi', '0']]);
    expect(r.totals).toEqual({ short: 1, long: 1, gap: 1 });
    expect(r.issues.map((i) => [i.line, i.kind])).toEqual([[2, 'short'], [3, 'long'], [3, 'gap']]);
  });
  it('senza pulizia tiene il riempimento', () => {
    expect(parseFixed(['Mele     0012'], layout, false).rows[0]).toEqual(['Mele    ', '0012']);
  });
  it('toglie il riempimento senza perdere lo zero né il segno', () => {
    expect(unpad('-00012', 'right', '0')).toBe('-12');
    expect(unpad('000', 'right', '0')).toBe('0');
    expect(unpad('000.50', 'right', '0')).toBe('0.50');
    expect(unpad('  a b  ', 'left', ' ')).toBe('  a b');
  });
  it('divide le righe', () => {
    expect(splitLines('﻿a\r\nb\n\nc\r\n\u001a')).toEqual(['a', 'b', '', 'c']);
  });
});

describe('scrittura', () => {
  it('riempie, mantiene il segno e segnala i troncamenti', () => {
    const w = writeFixed([['Mele', '-12'], ['Melagrana dolce', '12345'], ['a\nb', '']], layout);
    expect(w.lines).toEqual(['Mele     -012', 'Melagran 1234', 'a b      0000']);
    expect(w.overflowCount).toBe(2);
    expect(w.overflows[0]).toEqual({ row: 2, column: 'nome', value: 'Melagrana dolce', length: 8 });
    expect(w.cleaned).toBe(1);
  });
  it('andata e ritorno', () => {
    const records = [['Caffè', '-7'], ['😀 ok', '0']];
    expect(parseFixed(writeFixed(records, layout).lines, layout, true).rows).toEqual(records);
  });
  it('associa il CSV per nome o per posizione', () => {
    const m = mapRecords([['qta', 'altro'], ['3', 'x']], layout, true);
    expect(m).toEqual({ records: [['', '3']], missing: ['nome'], ignored: 1 });
    expect(mapRecords([['a', '1', 'z']], layout, false)).toEqual({ records: [['a', '1']], missing: [], ignored: 1 });
  });
});

describe('proposta e righello', () => {
  it('riconosce colonne a sinistra e a destra', () => {
    const lines = ['nome    qta', 'Mele      5', 'Banane  120'];
    const cols = proposeColumns(lines, true);
    expect(cols.map((c) => [c.name, c.align])).toEqual([['nome', 'left'], ['qta', 'right']]);
    expect(layoutWidth(cols)).toBe(11);
    expect(parseFixed(lines.slice(1), cols, true).rows).toEqual([['Mele', '5'], ['Banane', '120']]);
  });
  it('lo zero iniziale diventa riempimento; file vuoto senza colonne', () => {
    expect(proposeColumns(['ab 007', 'cd 012'], false)[1]).toMatchObject({ align: 'right', pad: '0' });
    expect(proposeColumns([], false)).toEqual([]);
  });
  it('righello', () => {
    const [tens, units, marks] = ruler(12, layout);
    expect(units).toBe('123456789012');
    expect(tens).toBe('         1  ');
    expect(marks).toBe('|------- |--');
  });
});

describe('codifiche', () => {
  it('riconosce UTF-8 e Windows-1252', () => {
    expect(decodeBytes(new TextEncoder().encode('perché €'), 'auto')).toEqual({ text: 'perché €', encoding: 'utf-8' });
    // 0x80 = euro, 0xE9 = é, 0x92 = apostrofo tipografico
    expect(decodeBytes(Uint8Array.from([0x80, 0xe9, 0x92]), 'auto')).toEqual({ text: '€é’', encoding: 'windows-1252' });
  });
  it('codifica in Windows-1252 e dice cosa non esiste', () => {
    const r = encodeText('€é’Ω', 'windows-1252');
    expect([...r.bytes]).toEqual([0x80, 0xe9, 0x92, 0x3f]);
    expect(r.unmappable).toEqual(['Ω']);
  });
  it('le due lingue hanno le stesse chiavi', () => {
    expect(Object.keys(FXW_DICTIONARIES.en).sort()).toEqual(Object.keys(FXW_DICTIONARIES.it).sort());
  });
});
