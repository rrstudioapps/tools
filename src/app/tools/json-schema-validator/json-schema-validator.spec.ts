// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Casi nella forma della JSON-Schema-Test-Suite ufficiale (draft7 e draft2020-12).
import { checkTexts, MAX_INPUT } from './check';
import { isValidFormat } from './formats';
import { canonical, isMultipleOf, MAX_ERRORS, validate, type Options } from './json-schema-validator';

/** Ogni caso: schema, dati validi, dati non validi. */
type Case = [string, unknown, unknown[], unknown[]];

const run = (cases: Case[], options: Partial<Options> = {}): void => {
  it.each(cases)('%s', (_name, schema, good, bad) => {
    for (const v of good) expect([v, validate(schema, v, options).valid]).toEqual([v, true]);
    for (const v of bad) expect([v, validate(schema, v, options).valid]).toEqual([v, false]);
  });
};

describe('tipi, valori e numeri', () => {
  run([
    ['integer accetta 1.0', { type: 'integer' }, [1, 1.0, -5], [1.5, '1', null]],
    ['più tipi', { type: ['object', 'null'] }, [{}, null], [[], 0]],
    ['enum con oggetti', { enum: [6, 'foo', [], true, { foo: 12 }] }, [6, [], { foo: 12 }], [{ foo: false }, { foo: 12, boo: 42 }]],
    ['const 0 non è false', { const: 0 }, [0, 0.0], [false, '', []]],
    ['const con chiavi in altro ordine', { const: { a: 1, b: 2 } }, [{ b: 2, a: 1 }], [{ a: 1 }]],
    ['minimum ignora i non numeri', { minimum: 1.1 }, [2.6, 1.1, 'x'], [0.6]],
    ['estremi esclusi', { exclusiveMinimum: 1.1, exclusiveMaximum: 3 }, [2], [1.1, 3]],
    ['multipleOf decimale', { multipleOf: 0.0001 }, [0.0075], [0.00751]],
    ['schema false', false, [], [1, null]],
    ['schema true', true, [1, null, {}], []],
  ]);
  it('multipleOf senza errori di virgola mobile', () => {
    expect(isMultipleOf(19.99, 0.01)).toBe(true);
    expect(isMultipleOf(1e308, 0.5)).toBe(true);
    expect(isMultipleOf(35, 1.5)).toBe(false);
  });
  it('forma canonica con chiavi ordinate', () => {
    expect(canonical({ b: [1, { d: 1, c: 2 }], a: null })).toBe('{"a":null,"b":[1,{"c":2,"d":1}]}');
  });
});

describe('testi e format', () => {
  run([
    ['maxLength conta i caratteri Unicode', { maxLength: 2 }, ['fo', '\u{1F4A9}\u{1F4A9}'], ['foo']],
    ['minLength', { minLength: 2 }, ['fo', 1], ['f', '\u{1F4A9}']],
    ['pattern non ancorato', { pattern: 'a+' }, ['xxaayy', 123], ['xyz']],
    ['format email', { format: 'email' }, ['joe.bloggs@example.com', 12], ['2962', '.test@example.com']],
  ]);
  it('format spento: non boccia', () => {
    expect(validate({ format: 'email' }, 'x', { formats: false }).valid).toBe(true);
  });
  it.each([
    ['date', '2020-02-29', '2021-02-29'],
    ['date-time', '1998-12-31T23:59:60Z', '1998-12-31T22:59:60Z'],
    ['time', '08:30:06+00:20', '08:30:06'],
    ['duration', 'P4Y', 'P1Y2D'],
    ['ipv4', '192.168.0.1', '087.10.0.1'],
    ['ipv6', '::42:ff:1', '12345::'],
    ['hostname', 'www.example.com', '-hyphen-start'],
    ['uri', 'urn:isbn:0451450523', '//foo.bar/?baz=qux'],
    ['uri-reference', '/abc', '\\\\WINDOWS\\fileshare'],
    ['uuid', '2EB8AA08-AA98-11EA-B4AA-73B441D16380', '2eb8aa08-aa98-11ea-b4aa73b44-1d16380'],
    ['json-pointer', '/foo/bar~0/baz~1/%a', '/foo/bar~'],
    ['relative-json-pointer', '0#', '-1/foo'],
  ])('format %s', (format, good, bad) => {
    expect(isValidFormat(format, good)).toBe(true);
    expect(isValidFormat(format, bad)).toBe(false);
  });
});

describe('array', () => {
  run([
    ['prefixItems e items', { prefixItems: [{}], items: false }, [[], [1]], [[1, 2]]],
    ['contains', { contains: { minimum: 5 } }, [[3, 4, 5], 'x'], [[], [2, 3]]],
    ['minContains e maxContains', { contains: { const: 1 }, minContains: 2, maxContains: 3 }, [[1, 1]], [[1], [1, 1, 1, 1]]],
    ['minContains 0', { contains: { const: 1 }, minContains: 0 }, [[], [2]], []],
    ['uniqueItems distingue 1 e true', { uniqueItems: true }, [[1, true], [{ a: 1 }, { a: 2 }]], [[1, 1.0], [{ a: 1, b: 2 }, { b: 2, a: 1 }]]],
    ['minItems e maxItems', { minItems: 1, maxItems: 2 }, [[1]], [[], [1, 2, 3]]],
    ['unevaluatedItems con prefixItems', { allOf: [{ prefixItems: [true] }], unevaluatedItems: false }, [[1]], [[1, 2]]],
  ]);
  run(
    [['draft 7: items tupla e additionalItems', { items: [{}], additionalItems: { type: 'integer' } }, [[null, 2]], [[null, 'x']]]],
    { draft: '07' },
  );
});

describe('oggetti', () => {
  run([
    ['required con nomi di Object', { required: ['__proto__', 'constructor'] }, [JSON.parse('{"__proto__":1,"constructor":2}'), []], [{}]],
    [
      'properties, patternProperties, additionalProperties',
      { properties: { foo: {} }, patternProperties: { '^v': {} }, additionalProperties: false },
      [{ foo: 1 }, { vroom: 1 }],
      [{ quux: 1 }],
    ],
    ['propertyNames', { propertyNames: { maxLength: 3 } }, [{ f: 1 }, {}], [{ foobar: 1 }]],
    ['dependentRequired', { dependentRequired: { bar: ['foo'] } }, [{}, { foo: 1, bar: 2 }], [{ bar: 2 }]],
    ['dependentSchemas', { dependentSchemas: { bar: { required: ['foo'] } } }, [{ foo: 1 }], [{ bar: 1 }]],
    ['unevaluatedProperties vede gli allOf', { allOf: [{ properties: { a: {} } }], unevaluatedProperties: false }, [{ a: 1 }], [{ b: 1 }]],
    [
      'unevaluatedProperties non vede i cugini',
      { allOf: [{ properties: { a: {} } }, { unevaluatedProperties: false }] },
      [{}],
      [{ a: 1 }],
    ],
  ]);
  run([['draft 7: dependencies', { dependencies: { a: ['b'], c: { required: ['d'] } } }, [{ a: 1, b: 1 }, {}], [{ a: 1 }, { c: 1 }]]], { draft: '07' });
});

describe('combinazioni e riferimenti', () => {
  run([
    ['anyOf', { anyOf: [{ type: 'integer' }, { minimum: 2 }] }, [1, 2.5], [1.5]],
    ['oneOf', { oneOf: [{ type: 'integer' }, { minimum: 2 }] }, [1, 2.5], [3, 1.5]],
    ['not', { not: { type: 'integer' } }, ['foo'], [1]],
    ['if, then, else', { if: { exclusiveMaximum: 0 }, then: { minimum: -10 }, else: { multipleOf: 2 } }, [-1, 4], [-100, 3]],
    ['ref ricorsivo alla radice', { properties: { foo: { $ref: '#' } }, additionalProperties: false }, [{ foo: { foo: false } }], [{ foo: { bar: false } }]],
    ['ref con escape ~ e %', { $defs: { 'a/b~c%': { type: 'integer' } }, $ref: '#/$defs/a~1b~0c%25' }, [1], ['x']],
    ['ref verso $anchor', { $ref: '#foo', $defs: { A: { $anchor: 'foo', type: 'integer' } } }, [1], ['a']],
    [
      'ref relativo a $id',
      { $id: 'http://localhost:1234/tree', items: { $ref: 'node' }, $defs: { n: { $id: 'node', type: 'integer' } } },
      [[1]],
      [['a']],
    ],
    ['ref con accanto altre parole (2020-12)', { $defs: { a: { type: 'array' } }, $ref: '#/$defs/a', maxItems: 2 }, [[1]], [[1, 2, 3], 'x']],
  ]);
  it('draft 7 ignora le parole accanto a $ref e lo segnala', () => {
    const schema = { $schema: 'http://json-schema.org/draft-07/schema#', definitions: { a: { type: 'array' } }, properties: { x: { $ref: '#/definitions/a', maxItems: 2 } } };
    const r = validate(schema, { x: [1, 2, 3] });
    expect(r.draft).toBe('07');
    expect(r.valid).toBe(true);
    expect(r.incomplete).toBe(false);
    expect(r.warnings.map((w) => w.code)).toContain('siblingsIgnored');
  });
  it('un riferimento su se stesso non va in ciclo', () => {
    const r = validate({ $ref: '#' }, 1);
    expect(r.warnings.map((w) => w.code)).toContain('loop');
  });
});

describe('errori e avvisi', () => {
  it('percorsi JSON Pointer di istanza e schema', () => {
    const r = validate({ properties: { 'a/b': { items: { type: 'string' } } } }, { 'a/b': ['x', 1] });
    expect(r.errors).toEqual([
      { code: 'type', params: { expected: 'string', actual: 'number' }, instancePath: '/a~1b/1', schemaPath: '/properties/a~1b/items/type' },
    ]);
  });
  it('limita gli errori elencati ma li conta tutti', () => {
    const r = validate({ items: false }, Array.from({ length: MAX_ERRORS + 5 }, () => 1));
    expect(r.errors).toHaveLength(MAX_ERRORS);
    expect(r.errorCount).toBe(MAX_ERRORS + 5);
  });
  it.each([
    ['unsupported', { $dynamicRef: '#x' }],
    ['unknownKeyword', { requird: ['a'] }],
    ['remoteRef', { $ref: 'https://example.com/s.json' }],
    ['badRef', { $ref: '#/$defs/no' }],
    ['badPattern', { pattern: '(' }],
    ['badKeyword', { minLength: -1 }],
    ['unknownFormat', { format: 'targa' }],
    ['otherDraft', { additionalItems: false }],
  ])('%s rende il controllo incompleto', (code, schema) => {
    const r = validate(schema, {});
    expect(r.warnings.map((w) => w.code)).toContain(code);
    expect(r.incomplete).toBe(true);
  });
  it('senza pattern lo dichiara', () => {
    const r = validate({ pattern: '^a$', patternProperties: { x: false }, additionalProperties: false }, 'b', { patterns: false });
    expect(r.valid).toBe(true);
    expect(r.incomplete).toBe(true);
  });
});

describe('testi in ingresso', () => {
  it('segnala vuoto, troppo grande e sintassi con riga e colonna', () => {
    expect(checkTexts(' ', '1', {})).toEqual({ kind: 'empty', source: 'schema' });
    expect(checkTexts('{}', 'x'.repeat(MAX_INPUT + 1), {})).toEqual({ kind: 'tooLarge', source: 'data' });
    expect(checkTexts('{}', '{\n"a": 1,\n}', {})).toMatchObject({ kind: 'syntax', source: 'data', line: 3, problem: { kind: 'trailingComma' } });
  });
  it('valida due testi corretti', () => {
    expect(checkTexts('{"type":"string"}', '"a"', {})).toMatchObject({ kind: 'done', result: { valid: true } });
  });
});
