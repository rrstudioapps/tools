// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_DEPTH, MAX_INPUT, blockStringValue, formatGraphql, minifyGraphql, parseGraphql, type GqlError } from './graphql-formatter';

function doc(src: string) {
  const r = parseGraphql(src);
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.doc;
}
const format = (src: string) => formatGraphql(doc(src), 2);
const minify = (src: string) => minifyGraphql(doc(src));
function error(src: string): GqlError {
  const r = parseGraphql(src);
  if (r.ok) throw new Error('atteso un errore');
  return r.error;
}

const QUERY = 'query Hero($ep:Episode=JEDI,$withFriends:Boolean!){hero(episode:$ep){name,friends@include(if:$withFriends){...F ...on Droid{primaryFunction}}}} fragment F on Character{id}';
const SDL = '"""\nUn personaggio\n"""\ntype Human implements Character&Node@key(fields:"id"){"id" id:ID! friends(first:Int=10,after:String):[Character!]!} union S=|Human|Droid enum E{A B} input I{a:[Int]=[1,2] o:O={x:1,y:"z"}} directive @key(fields:String!)repeatable on OBJECT|INTERFACE schema{query:Query} scalar Date extend type Human{age:Int}';

describe('query', () => {
  it('formatta', () => {
    expect(format(QUERY)).toBe(
      [
        'query Hero($ep: Episode = JEDI, $withFriends: Boolean!) {',
        '  hero(episode: $ep) {',
        '    name',
        '    friends @include(if: $withFriends) {',
        '      ...F',
        '      ... on Droid {',
        '        primaryFunction',
        '      }',
        '    }',
        '  }',
        '}',
        '',
        'fragment F on Character {',
        '  id',
        '}',
        '',
      ].join('\n'),
    );
  });
  it('minifica senza cambiare i token', () => {
    expect(minify(QUERY)).toBe(
      'query Hero($ep:Episode=JEDI$withFriends:Boolean!){hero(episode:$ep){name friends@include(if:$withFriends){...F...on Droid{primaryFunction}}}}fragment F on Character{id}',
    );
  });
  it('gestisce operazioni anonime, alias, valori e rientro di 4', () => {
    expect(format('query($a:Int){x:y(l:[1,-2.5e3,true,null],o:{},s:"a\\"b")}')).toBe(
      'query ($a: Int) {\n  x: y(l: [1, -2.5e3, true, null], o: {}, s: "a\\"b")\n}\n',
    );
    expect(formatGraphql(doc('{a{b}}'), 4)).toBe('{\n    a {\n        b\n    }\n}\n');
  });
  it('non aggiunge lo spazio a un campo chiamato «query»', () => {
    expect(format('{a{b}query(x:1)}')).toContain('  query(x: 1)');
    expect(format('{a}query($x:Int){b}')).toContain('\n\nquery ($x: Int) {');
  });
  it('tiene i commenti al loro posto', () => {
    const src = '# intestazione\n{\n  a # in coda\n  # prima di b\n  b\n  # ultimo\n}\n# fine';
    expect(format(src)).toBe('# intestazione\n{\n  a # in coda\n  # prima di b\n  b\n  # ultimo\n}\n# fine\n');
    expect(minify(src)).toBe('{a b}');
  });
});

describe('schema', () => {
  it('formatta tutte le definizioni ed è stabile', () => {
    const out = format(SDL);
    expect(out).toContain('"""\nUn personaggio\n"""\ntype Human implements Character & Node @key(fields: "id") {\n  "id"\n  id: ID!\n  friends(first: Int = 10, after: String): [Character!]!\n}');
    expect(out).toContain('union S = Human | Droid\n');
    expect(out).toContain('input I {\n  a: [Int] = [1, 2]\n  o: O = {x: 1, y: "z"}\n}');
    expect(out).toContain('directive @key(fields: String!) repeatable on OBJECT | INTERFACE\n');
    expect(out).toContain('schema {\n  query: Query\n}\n\nscalar Date\n\nextend type Human {');
    expect(format(out)).toBe(out);
    expect(minify(out)).toBe(minify(SDL));
    expect(doc(SDL).summary).toEqual({ operations: 0, fragments: 0, types: 8 });
  });
  it('mette su più righe gli argomenti con descrizione', () => {
    expect(format('type Q { f("a" a: Int, b: Int): Int }')).toBe('type Q {\n  f(\n    "a"\n    a: Int\n    b: Int\n  ): Int\n}\n');
  });
  it('rientra le stringhe a blocco senza cambiarne il valore', () => {
    const src = 'type Q {\n      """\n      riga\n        rientrata\n      """\n f: Int }';
    const out = format(src);
    expect(out).toContain('  """\n  riga\n    rientrata\n  """\n  f: Int');
    expect(format(out)).toBe(out);
    expect(minify(src)).toBe('type Q{"riga\\n  rientrata"f:Int}');
  });
});

describe('blockStringValue (esempio della specifica)', () => {
  it('toglie il rientro comune e le righe vuote ai bordi', () => {
    const raw = '"""\n    Hello,\n      World!\n\n    Yours,\n      GraphQL.\n  """';
    expect(blockStringValue(raw)).toBe('Hello,\n  World!\n\nYours,\n  GraphQL.');
    expect(blockStringValue('"""a \\""" b"""')).toBe('a """ b');
  });
});

describe('errori', () => {
  it('indica riga e colonna', () => {
    expect(error('{\n  a(\n}')).toMatchObject({ code: 'expected', wanted: 'name', line: 3, column: 1 });
    expect(error('query {\n  a b:\n}')).toMatchObject({ code: 'expected', line: 3 });
    expect(error('{ a ?}')).toMatchObject({ code: 'char', found: '?', line: 1, column: 5 });
    expect(error('{ a(s: "x) }')).toMatchObject({ code: 'string', column: 8 });
    expect(error('{ a(s: "\\q") }').code).toBe('escape');
    expect(error('"""aperta\n\n')).toMatchObject({ code: 'string', line: 1 });
  });
  it('rifiuta ciò che la grammatica vieta', () => {
    for (const n of ['01', '1.', '.5', '1a', '-']) expect(parseGraphql(`{ a(x: ${n}) }`).ok).toBe(false);
    expect(error('query($a: Int = $b) { a }').code).toBe('variable');
    expect(error('fragment on on T { a }').code).toBe('fragmentOn');
    expect(error('enum E { true }').code).toBe('enumValue');
    expect(error('"d" query { a }').code).toBe('description');
    expect(error('{ }')).toMatchObject({ code: 'expected', wanted: 'selection' });
    expect(error('{ a() }').code).toBe('expected');
    expect(error('type T {}').code).toBe('expected');
    expect(error('extend type T').code).toBe('expected');
    expect(error('extend scalar S').code).toBe('expected');
    expect(error('extend directive @a on FIELD').code).toBe('expected');
    expect(error('directive @a on NOPE')).toMatchObject({ wanted: 'location' });
    expect(error('')).toMatchObject({ wanted: 'definition' });
    expect(error('{ a(l: [1 }').code).toBe('expected');
    expect(error('{ a(l: [').code).toBe('expected');
  });
  it('limita profondità e dimensione', () => {
    const nested = (n: number) => '{a'.repeat(n) + '}'.repeat(n);
    expect(parseGraphql(nested(MAX_DEPTH)).ok).toBe(true);
    expect(error(nested(MAX_DEPTH + 1)).code).toBe('depth');
    expect(error(`{a(x:${'['.repeat(5000)}`).code).toBe('depth');
    expect(error(`{a(x:Int)}${' '.repeat(MAX_INPUT)}`).code).toBe('tooLarge');
    expect(error(`query($a: ${'['.repeat(5000)}`).code).toBe('depth');
  });
});
