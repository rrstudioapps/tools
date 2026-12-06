// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_DEPTH, MAX_INPUT, isValidIdentifier, jsonToTypescript, propKey, singularize, toPascalCase, type Options } from './json-to-typescript';

const gen = (json: unknown, o: Partial<Options> = {}): string => {
  const r = jsonToTypescript(typeof json === 'string' ? json : JSON.stringify(json), { exported: false, ...o });
  if (!r.ok) throw new Error('errore ' + r.error);
  return r.code;
};

describe('nomi', () => {
  it('PascalCase dalle chiavi', () => {
    expect(toPascalCase('user_name')).toBe('UserName');
    expect(toPascalCase('user-name')).toBe('UserName');
    expect(toPascalCase('userName')).toBe('UserName');
    expect(toPascalCase('user name')).toBe('UserName');
    expect(toPascalCase('HTTP-status')).toBe('HTTPStatus');
    expect(toPascalCase('città')).toBe('Città');
  });
  it('chiavi senza lettere, con cifre iniziali o nomi globali', () => {
    expect(toPascalCase('@@@')).toBe('Item');
    expect(toPascalCase('')).toBe('Item');
    expect(toPascalCase('123abc')).toBe('T123abc');
    expect(toPascalCase('date')).toBe('DateType');
    expect(toPascalCase('error')).toBe('ErrorType');
  });
  it('singolare del nome di un array', () => {
    expect(singularize('Items')).toBe('Item');
    expect(singularize('Categories')).toBe('Category');
    expect(singularize('Boxes')).toBe('Box');
    expect(singularize('Matches')).toBe('Match');
    expect(singularize('Data')).toBe('DataItem');
    expect(singularize('Status')).toBe('StatusItem');
    expect(singularize('News')).toBe('NewsItem');
    expect(singularize('Users')).toBe('User');
  });
  it('chiavi valide o da quotare', () => {
    expect(isValidIdentifier('abc_1$')).toBe(true);
    expect(isValidIdentifier('1abc')).toBe(false);
    expect(isValidIdentifier('my-key')).toBe(false);
    expect(propKey('my-key')).toBe('"my-key"');
    expect(propKey('a"b')).toBe('"a\\"b"');
    expect(propKey('class')).toBe('class');
  });
});

describe('inferenza di base', () => {
  it('oggetto semplice', () => {
    expect(gen({ id: 1, name: 'x', ok: true, none: null })).toBe(
      'interface Root {\n  id: number;\n  name: string;\n  ok: boolean;\n  none: null;\n}',
    );
  });
  it('oggetto annidato con nome dalla chiave', () => {
    expect(gen({ user: { first_name: 'a' } })).toBe(
      'interface Root {\n  user: User;\n}\n\ninterface User {\n  first_name: string;\n}',
    );
  });
  it('array di primitivi, misti e vuoti', () => {
    expect(gen({ a: [1, 2], b: [1, 'x', null], c: [] })).toBe(
      'interface Root {\n  a: number[];\n  b: (string | number | null)[];\n  c: unknown[];\n}',
    );
  });
  it('array di array', () => {
    expect(gen({ m: [[1], ['a']] })).toContain('m: (string | number)[][];');
    expect(gen({ m: [[], [1]] })).toContain('m: number[][];');
  });
  it('radice array di oggetti e radice primitiva', () => {
    expect(gen([{ a: 1 }, { a: 2 }])).toBe('type Root = RootItem[];\n\ninterface RootItem {\n  a: number;\n}');
    expect(gen('"ciao"')).toBe('type Root = string;');
    expect(gen('[]')).toBe('type Root = unknown[];');
    expect(gen('null')).toBe('type Root = null;');
  });
  it('oggetto vuoto diventa Record', () => {
    expect(gen({ a: {} })).toContain('a: Record<string, unknown>;');
  });
});

describe('opzioni', () => {
  const rows = [{ id: 1, name: 'a' }, { id: 2, tag: 'x' }];
  it('campi opzionali quando mancano in alcuni elementi', () => {
    const code = gen({ rows });
    expect(code).toContain('rows: Row[];');
    expect(code).toContain('interface Row {\n  id: number;\n  name?: string;\n  tag?: string;\n}');
  });
  it('senza l\'opzione i campi restano obbligatori', () => {
    expect(gen({ rows }, { optional: false })).toContain('interface Row {\n  id: number;\n  name: string;\n  tag: string;\n}');
  });
  it('un campo con tipi diversi diventa unione', () => {
    expect(gen({ r: [{ v: 1 }, { v: 'x' }] })).toContain('v: string | number;');
  });
  it('unione di forme: oggetti diversi restano separati', () => {
    const code = gen({ rows }, { objects: 'union' });
    expect(code).toContain('rows: (Row | Row2)[];');
    expect(code).toContain('interface Row {\n  id: number;\n  name: string;\n}');
    expect(code).toContain('interface Row2 {\n  id: number;\n  tag: string;\n}');
  });
  it('unione di forme: stesse chiavi si fondono comunque', () => {
    const code = gen({ rows: [{ a: 1 }, { a: 'x' }, { b: 1 }] }, { objects: 'union' });
    expect(code).toContain('rows: (Row | Row2)[];');
    expect(code).toContain('a: string | number;');
  });
  it('readonly su campi e array, con parentesi giuste', () => {
    const code = gen({ a: [1], b: [[1]], c: [1, 'x'], d: [] }, { readonly: true });
    expect(code).toContain('readonly a: readonly number[];');
    expect(code).toContain('readonly b: readonly (readonly number[])[];');
    expect(code).toContain('readonly c: readonly (string | number)[];');
    expect(code).toContain('readonly d: readonly unknown[];');
  });
  it('export e stile type', () => {
    expect(gen({ a: { b: 1 } }, { exported: true, style: 'type' })).toBe(
      'export type Root = {\n  a: A;\n};\n\nexport type A = {\n  b: number;\n};',
    );
    expect(gen({ a: 1 }, { exported: true })).toBe('export interface Root {\n  a: number;\n}');
    expect(gen('[1]', { exported: true })).toBe('export type Root = number[];');
  });
  it('null come | null o assorbito', () => {
    const j = { a: [{ v: 1 }, { v: null }], b: [1, null], c: null };
    const on = gen(j);
    expect(on).toContain('v: number | null;');
    expect(on).toContain('b: (number | null)[];');
    expect(on).toContain('c: null;');
    const off = gen(j, { nullable: false });
    expect(off).toContain('v?: number;');
    expect(off).toContain('b: number[];');
    expect(off).toContain('c: null;');
  });
  it('nome radice a scelta, portato in PascalCase', () => {
    expect(gen({ a: 1 }, { rootName: 'api response' })).toContain('interface ApiResponse {');
    expect(gen({ a: 1 }, { rootName: '' })).toContain('interface Item {');
    expect(gen({ a: 1 }, { rootName: 'Date' })).toContain('interface DateType {');
  });
  it('chiavi non valide quotate', () => {
    expect(gen({ 'my-key': 1, '1a': 2, 'a b': 3, ok: 4 })).toBe(
      'interface Root {\n  "my-key": number;\n  "1a": number;\n  "a b": number;\n  ok: number;\n}',
    );
  });
});

describe('collisioni di nomi', () => {
  it('stesso nome con forme diverse: suffisso numerico', () => {
    const code = gen({ a: { data: { x: 1 } }, b: { data: { y: 1 } } });
    expect(code).toContain('interface Data {\n  x: number;\n}');
    expect(code).toContain('interface Data2 {\n  y: number;\n}');
  });
  it('stesso nome e stessa forma: un solo tipo riusato', () => {
    const code = gen({ home: { geo: { lat: 1 } }, work: { geo: { lat: 2 } } });
    expect(code.match(/interface Geo /g)).toHaveLength(1);
    expect(code).not.toContain('Geo2');
    expect(code).toContain('interface Home {\n  geo: Geo;\n}');
    expect(code).toContain('interface Work {\n  geo: Geo;\n}');
  });
  it('chiave uguale al nome radice', () => {
    const code = gen({ root: { a: 1 } });
    expect(code).toContain('interface Root {\n  root: Root2;\n}');
    expect(code).toContain('interface Root2 {');
  });
  it('un nome globale non viene mai dichiarato', () => {
    const code = gen({ date: { y: 1 }, error: { m: 'x' } });
    expect(code).not.toMatch(/interface Date /);
    expect(code).toContain('interface DateType {');
    expect(code).toContain('interface ErrorType {');
  });
  it('chiavi che danno lo stesso PascalCase restano distinte', () => {
    const code = gen({ user_info: { a: 1 }, 'user-info': { b: 1 } });
    expect(code).toContain('interface UserInfo {\n  a: number;');
    expect(code).toContain('interface UserInfo2 {\n  b: number;');
  });
  it('elemento di array con il nome singolare', () => {
    expect(gen({ categories: [{ n: 1 }] })).toContain('categories: Category[];');
  });
});

describe('errori e limiti', () => {
  it('vuoto, sintassi errata', () => {
    expect(jsonToTypescript('   ')).toEqual({ ok: false, error: 'empty' });
    const r = jsonToTypescript('{"a": }');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('syntax');
    expect(jsonToTypescript("{'a': 1}").ok).toBe(false);
  });
  it('BOM iniziale ammesso', () => {
    expect(jsonToTypescript('﻿{"a":1}').ok).toBe(true);
  });
  it('troppo grande', () => {
    const big = '"' + 'a'.repeat(MAX_INPUT) + '"';
    expect(jsonToTypescript(big)).toEqual({ ok: false, error: 'tooBig' });
    expect(jsonToTypescript('"' + 'a'.repeat(MAX_INPUT - 10) + '"').ok).toBe(true);
  });
  it('troppo profondo', () => {
    const deep = '['.repeat(MAX_DEPTH + 5) + ']'.repeat(MAX_DEPTH + 5);
    expect(jsonToTypescript(deep)).toEqual({ ok: false, error: 'tooDeep' });
    const ok = '['.repeat(10) + ']'.repeat(10);
    expect(jsonToTypescript(ok).ok).toBe(true);
  });
  it('chiave __proto__ trattata come una normale', () => {
    expect(gen('{"__proto__": {"a": 1}}')).toContain('__proto__: Proto;');
  });
  it('array grande di oggetti omogenei', () => {
    const arr = Array.from({ length: 2000 }, (_, i) => ({ id: i, name: 'n' + i }));
    expect(gen({ arr })).toContain('interface ArrItem {\n  id: number;\n  name: string;\n}');
  });
  it('conta le dichiarazioni', () => {
    const r = jsonToTypescript('{"a":{"b":{}}}');
    expect(r.ok && r.declarations).toBe(2);
  });
});
