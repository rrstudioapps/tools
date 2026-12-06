// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  asciiName, asciiRows, codesToText, displayChar, filterRows, parseCode, textToInfo, utf8Hex, MAX_CODES, MAX_TEXT_CHARS,
} from './ascii-table';

describe('tabella ASCII', () => {
  const rows = asciiRows();

  it('ha 128 righe con le basi corrette', () => {
    expect(rows).toHaveLength(128);
    expect(rows[65]).toMatchObject({ dec: '65', hex: '41', oct: '101', bin: '01000001', char: 'A', display: 'A', name: '', control: false });
    expect(rows[0]).toMatchObject({ hex: '00', oct: '000', bin: '00000000', name: 'NUL', control: true });
    expect(rows[127]).toMatchObject({ hex: '7F', oct: '177', bin: '01111111', name: 'DEL', control: true });
  });

  it('nomi dei controlli', () => {
    expect(asciiName(10)).toBe('LF');
    expect(asciiName(13)).toBe('CR');
    expect(asciiName(27)).toBe('ESC');
    expect(asciiName(32)).toBe('SP');
    expect(asciiName(65)).toBe('');
  });

  it('simboli visibili per controlli e invisibili', () => {
    expect(displayChar(0)).toBe('␀');
    expect(displayChar(10)).toBe('␊');
    expect(displayChar(32)).toBe('␠');
    expect(displayChar(127)).toBe('␡');
    expect(displayChar(0xa0)).toBe('·');
    expect(displayChar(0x200b)).toBe('·');
    expect(displayChar(0x20ac)).toBe('€');
  });
});

describe('filtro', () => {
  const rows = asciiRows();
  const codes = (q: string, d?: (c: number) => string) => filterRows(rows, q, d).map((r) => r.code);

  it('vuoto: tutte le righe', () => {
    expect(codes('')).toHaveLength(128);
    expect(codes('   ')).toHaveLength(128);
  });
  it('un solo spazio: il carattere spazio', () => {
    expect(codes(' ')).toEqual([32]);
  });
  it('per carattere, decimale e prefissi', () => {
    expect(codes('A')).toEqual([65]);
    expect(codes('65')).toEqual([65]);
    expect(codes('0x41')).toEqual([65]);
    expect(codes('U+0041')).toEqual([65]);
    expect(codes('0b1000001')).toEqual([65]);
    expect(codes('0o101')).toEqual([65]);
  });
  it('per nome, anche parziale, ignorando le maiuscole', () => {
    expect(codes('lf')).toEqual([10]);
    expect(codes('DC')).toEqual([17, 18, 19, 20]);
  });
  it('per descrizione tradotta', () => {
    expect(codes('riga', (c) => (c === 10 ? 'Nuova riga' : ''))).toEqual([10]);
  });
  it('nessun risultato', () => {
    expect(codes('zzzz')).toEqual([]);
    expect(codes('200')).toEqual([]);
    expect(codes('€')).toEqual([]);
  });
  it('una lettera sola non cerca nei nomi', () => {
    expect(codes('n')).toEqual([110]);
  });
});

describe('parseCode', () => {
  it('basi e prefissi', () => {
    expect(parseCode('65', 'dec')).toBe(65);
    expect(parseCode('41', 'hex')).toBe(65);
    expect(parseCode('0x1F600', 'dec')).toBe(0x1f600);
    expect(parseCode('U+20AC', 'dec')).toBe(0x20ac);
    expect(parseCode('101', 'oct')).toBe(65);
    expect(parseCode('1000001', 'bin')).toBe(65);
  });
  it('rifiuta valori non validi', () => {
    expect(parseCode('', 'dec')).toBeNull();
    expect(parseCode('0x', 'dec')).toBeNull();
    expect(parseCode('-1', 'dec')).toBeNull();
    expect(parseCode('1.5', 'dec')).toBeNull();
    expect(parseCode('12a', 'dec')).toBeNull();
    expect(parseCode('8', 'oct')).toBeNull();
    expect(parseCode('2', 'bin')).toBeNull();
    expect(parseCode('G', 'hex')).toBeNull();
  });
});

describe('codesToText', () => {
  it('converte elenchi con separatori misti', () => {
    expect(codesToText('72, 105;33', 'dec')).toEqual({ ok: true, text: 'Hi!', codes: [72, 105, 33] });
    expect(codesToText('48 69', 'hex')).toMatchObject({ ok: true, text: 'Hi' });
  });
  it('oltre ASCII e prefissi', () => {
    const r = codesToText('U+1F600 0x20AC', 'dec');
    expect(r).toMatchObject({ ok: true, text: '😀€' });
  });
  it('errori', () => {
    expect(codesToText('', 'dec')).toMatchObject({ ok: false, error: 'empty' });
    expect(codesToText(' , ', 'dec')).toMatchObject({ ok: false, error: 'empty' });
    expect(codesToText('65 abc', 'dec')).toEqual({ ok: false, error: 'invalid', token: 'abc' });
    expect(codesToText('1114112', 'dec')).toEqual({ ok: false, error: 'range', token: '1114112' });
    expect(codesToText('1114111', 'dec')).toMatchObject({ ok: true });
    expect(codesToText('U+D800', 'dec')).toEqual({ ok: false, error: 'surrogate', token: 'U+D800' });
    expect(codesToText(Array(MAX_CODES + 1).fill('65').join(' '), 'dec')).toMatchObject({ ok: false, error: 'tooMany' });
  });
});

describe('textToInfo', () => {
  it('byte UTF-8 di ASCII, accentate, simboli ed emoji', () => {
    expect(utf8Hex(0x41)).toBe('41');
    expect(utf8Hex(0xe9)).toBe('C3 A9');
    expect(utf8Hex(0x20ac)).toBe('E2 82 AC');
    expect(utf8Hex(0x1f600)).toBe('F0 9F 98 80');
  });
  it('una riga per punto di codice', () => {
    const { items, truncated } = textToInfo('A😀');
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ char: '😀', cp: 0x1f600, unicode: 'U+1F600', utf8: 'F0 9F 98 80', bytes: 4 });
    expect(items[0]).toMatchObject({ unicode: 'U+0041', bytes: 1 });
    expect(truncated).toBe(false);
  });
  it('testo vuoto e troncamento', () => {
    expect(textToInfo('')).toEqual({ items: [], truncated: false });
    const r = textToInfo('a'.repeat(MAX_TEXT_CHARS + 1));
    expect(r.items).toHaveLength(MAX_TEXT_CHARS);
    expect(r.truncated).toBe(true);
  });
  it('carattere di controllo ha un simbolo visibile', () => {
    expect(textToInfo('\n').items[0].display).toBe('␊');
  });
});
