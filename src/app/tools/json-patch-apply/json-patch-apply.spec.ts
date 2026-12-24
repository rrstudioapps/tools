// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_CHARS, MAX_OPS, PatchError, applyMergePatch, applyPatch, deepEqual, generateMergePatch, generatePatch,
  hasUnsafeNumber, parsePointer, readJson, type ErrorCode,
} from './json-patch-apply';

const j = (s: string): unknown => JSON.parse(s);

function code(doc: unknown, patch: unknown): ErrorCode | 'ok' {
  try {
    applyPatch(doc, patch);
    return 'ok';
  } catch (e) {
    return (e as PatchError).code;
  }
}

describe('RFC 6902, appendice A', () => {
  const ok: [string, string, string, string][] = [
    ['A.1', '{"foo":"bar"}', '[{"op":"add","path":"/baz","value":"qux"}]', '{"baz":"qux","foo":"bar"}'],
    ['A.2', '{"foo":["bar","baz"]}', '[{"op":"add","path":"/foo/1","value":"qux"}]', '{"foo":["bar","qux","baz"]}'],
    ['A.3', '{"baz":"qux","foo":"bar"}', '[{"op":"remove","path":"/baz"}]', '{"foo":"bar"}'],
    ['A.4', '{"foo":["bar","qux","baz"]}', '[{"op":"remove","path":"/foo/1"}]', '{"foo":["bar","baz"]}'],
    ['A.5', '{"baz":"qux","foo":"bar"}', '[{"op":"replace","path":"/baz","value":"boo"}]', '{"baz":"boo","foo":"bar"}'],
    ['A.6', '{"foo":{"bar":"baz","waldo":"fred"},"qux":{"corge":"grault"}}', '[{"op":"move","from":"/foo/waldo","path":"/qux/thud"}]', '{"foo":{"bar":"baz"},"qux":{"corge":"grault","thud":"fred"}}'],
    ['A.7', '{"foo":["all","grass","cows","eat"]}', '[{"op":"move","from":"/foo/1","path":"/foo/3"}]', '{"foo":["all","cows","eat","grass"]}'],
    ['A.8', '{"baz":"qux","foo":["a",2,"c"]}', '[{"op":"test","path":"/baz","value":"qux"},{"op":"test","path":"/foo/1","value":2}]', '{"baz":"qux","foo":["a",2,"c"]}'],
    ['A.10', '{"foo":"bar"}', '[{"op":"add","path":"/child","value":{"grandchild":{}}}]', '{"foo":"bar","child":{"grandchild":{}}}'],
    ['A.11', '{"foo":"bar"}', '[{"op":"add","path":"/baz","value":"qux","xyz":123}]', '{"foo":"bar","baz":"qux"}'],
    ['A.14', '{"/":9,"~1":10}', '[{"op":"test","path":"/~01","value":10}]', '{"/":9,"~1":10}'],
    ['A.16', '{"foo":["bar"]}', '[{"op":"add","path":"/foo/-","value":["abc","def"]}]', '{"foo":["bar",["abc","def"]]}'],
  ];
  it.each(ok)('%s', (_, doc, patch, out) => expect(applyPatch(j(doc), j(patch))).toEqual(j(out)));

  it('A.9, A.12, A.13, A.15: errori', () => {
    expect(code({ baz: 'qux' }, [{ op: 'test', path: '/baz', value: 'bar' }])).toBe('test');
    expect(code({ foo: 'bar' }, [{ op: 'add', path: '/baz/bat', value: 'qux' }])).toBe('missing');
    expect(code({ foo: 'bar' }, j('[{"op":"add","path":"/baz","value":"qux","op":"remove"}]'))).toBe('missing');
    expect(code(j('{"/":9,"~1":10}'), [{ op: 'test', path: '/~01', value: '10' }])).toBe('test');
  });
});

describe('JSON Patch: casi limite', () => {
  it('è atomica e non modifica gli argomenti', () => {
    const doc = { a: [1] };
    const patch = [{ op: 'add', path: '/b', value: {} }, { op: 'add', path: '/b/c', value: 1 }, { op: 'remove', path: '/zz' }];
    expect(code(doc, patch)).toBe('missing');
    expect(doc).toEqual({ a: [1] });
    expect(patch[0]).toEqual({ op: 'add', path: '/b', value: {} });
  });

  it('indica il numero dell’operazione', () => {
    try {
      applyPatch({}, [{ op: 'add', path: '/a', value: 1 }, { op: 'boh', path: '/a' }]);
      throw new Error('doveva fallire');
    } catch (e) {
      expect([(e as PatchError).code, (e as PatchError).op]).toEqual(['op', 2]);
    }
  });

  it.each([
    [{}, {}, 'notArray'],
    [{}, [1], 'notObject'],
    [{}, [{ op: 'add', value: 1 }], 'path'],
    [{}, [{ op: 'add', path: '/a' }], 'value'],
    [{}, [{ op: 'move', path: '/a' }], 'from'],
    [{}, [{ op: 'add', path: 'a', value: 1 }], 'pointer'],
    [{}, [{ op: 'add', path: '/~2', value: 1 }], 'pointer'],
    [[1], [{ op: 'add', path: '/2', value: 1 }], 'index'],
    [[1], [{ op: 'add', path: '/01', value: 1 }], 'index'],
    [[1], [{ op: 'remove', path: '/-' }], 'index'],
    [[1], [{ op: 'replace', path: '/1', value: 1 }], 'index'],
    [{}, [{ op: 'replace', path: '/a', value: 1 }], 'missing'],
    [{}, [{ op: 'remove', path: '' }], 'removeRoot'],
    [{ a: { b: 1 } }, [{ op: 'move', from: '/a', path: '/a/c' }], 'intoItself'],
    [{ a: 1 }, [{ op: 'add', path: '/a/b', value: 1 }], 'missing'],
    [{}, [{ op: 'remove', path: '/toString' }], 'missing'],
  ] as [unknown, unknown, ErrorCode][])('%j con %j → %s', (doc, patch, expected) => expect(code(doc, patch)).toBe(expected));

  it('radice, null, move su se stesso', () => {
    expect(applyPatch({ a: 1 }, [{ op: 'replace', path: '', value: [1] }])).toEqual([1]);
    expect(applyPatch({ a: 1 }, [{ op: 'add', path: '', value: null }])).toBeNull();
    expect(applyPatch({ a: 1 }, [{ op: 'move', from: '/a', path: '/a' }])).toEqual({ a: 1 });
    expect(applyPatch({ a: null }, [{ op: 'test', path: '/a', value: null }])).toEqual({ a: null });
  });

  it('__proto__ è una chiave come le altre', () => {
    const out = applyPatch({}, [{ op: 'add', path: '/__proto__', value: { x: 1 } }]);
    expect(JSON.stringify(out)).toBe('{"__proto__":{"x":1}}');
    expect(({} as { x?: number }).x).toBeUndefined();
    expect(JSON.stringify(applyMergePatch({}, j('{"__proto__":{"y":1}}')))).toBe('{"__proto__":{"y":1}}');
  });

  it('limiti: troppe operazioni, copie che raddoppiano', () => {
    expect(code({}, Array.from({ length: MAX_OPS + 1 }, () => ({ op: 'test', path: '', value: {} })))).toBe('tooManyOps');
    const doubling = Array.from({ length: 30 }, (_, i) => ({ op: 'copy', from: '', path: `/k${i}` }));
    expect(code({ a: 1 }, doubling)).toBe('tooBig');
  });
});

describe('RFC 7386, appendice A', () => {
  it.each([
    ['{"a":"b"}', '{"a":"c"}', '{"a":"c"}'],
    ['{"a":"b"}', '{"b":"c"}', '{"a":"b","b":"c"}'],
    ['{"a":"b"}', '{"a":null}', '{}'],
    ['{"a":"b","b":"c"}', '{"a":null}', '{"b":"c"}'],
    ['{"a":["b"]}', '{"a":"c"}', '{"a":"c"}'],
    ['{"a":"c"}', '{"a":["b"]}', '{"a":["b"]}'],
    ['{"a":{"b":"c"}}', '{"a":{"b":"d","c":null}}', '{"a":{"b":"d"}}'],
    ['{"a":[{"b":"c"}]}', '{"a":[1]}', '{"a":[1]}'],
    ['["a","b"]', '["c","d"]', '["c","d"]'],
    ['{"a":"b"}', '["c"]', '["c"]'],
    ['{"a":"foo"}', 'null', 'null'],
    ['{"a":"foo"}', '"bar"', '"bar"'],
    ['{"e":null}', '{"a":1}', '{"e":null,"a":1}'],
    ['[1,2]', '{"a":"b","c":null}', '{"a":"b"}'],
    ['{}', '{"a":{"bb":{"ccc":null}}}', '{"a":{"bb":{}}}'],
  ])('%s + %s', (target, patch, out) => expect(applyMergePatch(j(target), j(patch))).toEqual(j(out)));
});

describe('generazione', () => {
  it.each([
    ['{"a":1,"b":[1,2,3],"c":{"d/e":1}}', '{"b":[1,5],"c":{"d/e":2,"~":null},"z":true}'],
    ['[1]', '[1,2,3]'],
    ['{"a":1}', '[1]'],
    ['1', '"1"'],
    ['{}', '{"__proto__":{"a":1}}'],
  ])('patch da %s a %s', (a, b) => expect(deepEqual(applyPatch(j(a), generatePatch(j(a), j(b))), j(b))).toBe(true));

  it('nessuna differenza, nessuna operazione', () => {
    expect(generatePatch({ a: 1, b: 2 }, { b: 2, a: 1 })).toEqual([]);
    expect(generateMergePatch({ a: 1 }, { a: 1 })).toEqual({ patch: {}, exact: true });
  });

  it('merge patch', () => {
    expect(generateMergePatch({ a: 1, b: { c: 1, d: 2 } }, { b: { c: 1, d: 3 } })).toEqual({ patch: { a: null, b: { d: 3 } }, exact: true });
    expect(generateMergePatch({ a: 1 }, { a: null }).exact).toBe(false);
  });
});

describe('lettura', () => {
  it('errori e puntatori', () => {
    expect(readJson('  ')).toEqual({ ok: false, error: 'empty' });
    expect(readJson('1'.repeat(MAX_CHARS + 1))).toEqual({ ok: false, error: 'tooLong' });
    expect(readJson('['.repeat(300) + ']'.repeat(300))).toEqual({ ok: false, error: 'tooDeep' });
    expect(readJson('{\n"a":1,}')).toMatchObject({ ok: false, error: 'syntax', line: 2, why: { kind: 'trailingComma' } });
    expect(parsePointer('/a~1b/~0')).toEqual(['a/b', '~']);
    expect(parsePointer('')).toEqual([]);
  });

  it('numeri che perderebbero precisione', () => {
    expect(hasUnsafeNumber('{"id":9007199254740993}')).toBe(true);
    expect(hasUnsafeNumber('[1e400]')).toBe(true);
    expect(hasUnsafeNumber('{"id":"9007199254740993","n":1.5}')).toBe(false);
  });
});
