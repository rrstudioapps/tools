// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  FlatError, MAX_ENTRIES, MAX_INDEX, SEPARATORS, flatten, parsePath, unflatten, type ErrorCode, type FlatOptions,
} from './json-flatten';

const dot: FlatOptions = { separator: '.', arrays: 'bracket' };
const num: FlatOptions = { separator: '.', arrays: 'dot' };

const code = (run: () => unknown): ErrorCode | 'ok' => {
  try {
    run();
    return 'ok';
  } catch (e) {
    return (e as FlatError).code;
  }
};

describe('appiattisci', () => {
  const doc = { a: { b: [1, { c: null }], d: {} }, e: [], f: 'x' };

  it('indici fra parentesi quadre', () => {
    expect(flatten(doc, dot)).toEqual({ 'a.b[0]': 1, 'a.b[1].c': null, 'a.d': {}, e: [], f: 'x' });
  });

  it('indici con il separatore', () => {
    expect(flatten(doc, { separator: '/', arrays: 'dot' })).toEqual({ 'a/b/0': 1, 'a/b/1/c': null, 'a/d': {}, e: [], f: 'x' });
  });

  it('protegge le chiavi con il separatore, le parentesi e le cifre', () => {
    expect(Object.keys(flatten({ 'a.b': { 'c[0]': 1, 'd\\': 2 } }, dot))).toEqual(['a\\.b.c\\[0]', 'a\\.b.d\\\\']);
    expect(Object.keys(flatten({ x: { '0': 1 } }, num))).toEqual(['x.\\0']);
    expect(Object.keys(flatten({ user_name: { id: 1 } }, { separator: '__', arrays: 'bracket' }))).toEqual(['user\\_name__id']);
  });

  it('radice array e radice semplice', () => {
    expect(flatten([1, [2]], dot)).toEqual({ '[0]': 1, '[1][0]': 2 });
    expect(code(() => flatten({}, dot))).toBe('root');
    expect(code(() => flatten([], dot))).toBe('root');
    expect(code(() => flatten(1, dot))).toBe('root');
  });

  it('limiti', () => {
    expect(code(() => flatten(Array.from({ length: MAX_ENTRIES + 1 }, () => 1), dot))).toBe('tooMany');
    let deep: unknown = 1;
    for (let i = 0; i < 300; i++) deep = [deep];
    expect(code(() => flatten(deep, dot))).toBe('tooDeep');
  });
});

describe('andata e ritorno con ogni separatore', () => {
  const nasty = JSON.parse(
    '{"a.b":1,"c/d":[1,[],{}],"e_f__g":{"0":"zero","01":2},"h:i":{"[0]":true},"\\\\":{"\\\\e":1},"":{"":[0]},"__proto__":{"x":1},"_":{"_":null},"e":{"a_":{"_b":3}}}',
  ) as unknown;
  const roots: unknown[] = [nasty, [[1], { a: 2 }], { '': [1, 2] }, { '': 1 }, { x: { '': { '': 1 } } }, { '0': 'a', '1': 'b' }];

  for (const separator of SEPARATORS) {
    for (const arrays of ['bracket', 'dot'] as const) {
      it(`${separator} ${arrays}`, () => {
        for (const value of roots) {
          const options = { separator, arrays };
          expect(JSON.stringify(unflatten(flatten(value, options), options))).toBe(JSON.stringify(value));
        }
      });
    }
  }
});

describe('ricostruisci', () => {
  it('array, buchi con null, ordine libero', () => {
    expect(unflatten({ 'a[2]': 'c', 'a[0]': 'a' }, dot)).toEqual({ a: ['a', null, 'c'] });
    expect(unflatten({ '1.x': 2, '0': 1 }, num)).toEqual([1, { x: 2 }]);
    expect(unflatten({ 'a.0': 1 }, dot)).toEqual({ a: { '0': 1 } });
    expect(unflatten({ a: { already: 'nested' } }, dot)).toEqual({ a: { already: 'nested' } });
    expect(parsePath('a[0][1].b', dot)).toEqual(['a', 0, 1, 'b']);
  });

  it.each([
    [{ a: 1, 'a.b': 2 }, 'conflict'],
    [{ 'a.b': 2, a: 1 }, 'conflict'],
    [{ 'a[0]': 1, 'a.b': 2 }, 'conflict'],
    [{ '[0]': 1, b: 2 }, 'conflict'],
    [{ 'a.x': 1, 'a.\\x': 2 }, 'conflict'],
    [{ 'a[x]': 1 }, 'path'],
    [{ 'a[0': 1 }, 'path'],
    [{ 'a[0]b': 1 }, 'path'],
    [{ 'a\\': 1 }, 'path'],
    [{ [`a[${MAX_INDEX + 1}]`]: 1 }, 'index'],
    [{ 'a[100000]': 1, 'b[100000]': 1 }, 'tooMany'],
    [{ ['a.'.repeat(300) + 'a']: 1 }, 'tooDeep'],
    [[1], 'notObject'],
    ['x', 'notObject'],
  ] as [unknown, ErrorCode][])('%j → %s', (flat, expected) => expect(code(() => unflatten(flat, dot))).toBe(expected));
});
