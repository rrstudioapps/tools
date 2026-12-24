// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MMG_DICTIONARIES } from './mail-merge.i18n';
import {
  MAX_ROWS, fileNames, joinDocuments, merge, parseCondition, parseTemplate, render, test, toTable, unknownFields, type Node,
} from './mail-merge';

const nodes = (t: string): Node[] => {
  const p = parseTemplate(t);
  if (!p.ok) throw new Error(p.error.code);
  return p.nodes;
};
const row = (o: Record<string, string>) => new Map(Object.entries(o));
const run = (t: string, o: Record<string, string>) => render(nodes(t), row(o), 'it');

describe('campi', () => {
  it('sostituisce senza distinguere maiuscole e spazi, in un solo passaggio', () => {
    expect(run('Ciao {{ Nome }}!', { nome: '{{altro}}' })).toBe('Ciao {{altro}}!');
  });
  it('usa il predefinito se vuoto o assente; il campo ignoto resta visibile', () => {
    expect(run('{{a|x}} {{b|y}} [{{c}}] {{d}}', { a: '  ', c: '' })).toBe('x y [] {{d}}');
  });
  it('lascia il testo che non è un campo', () => {
    expect(run('{{}} { a } {{', {})).toBe('{{}} { a } {{');
  });
});

describe('condizioni', () => {
  it('legge gli operatori', () => {
    expect(parseCondition(' città ')).toEqual({ field: 'città', op: 'truthy', value: '' });
    expect(parseCondition('!a')).toEqual({ field: 'a', op: 'falsy', value: '' });
    expect(parseCondition('a contains "x y"')).toEqual({ field: 'a', op: 'contains', value: 'x y' });
    expect(parseCondition('a>=10,5')).toEqual({ field: 'a', op: '>=', value: '10,5' });
    expect(parseCondition('a == “b”')?.value).toBe('b');
    for (const bad of ['', 'a ==', 'a == b', '== "x"', '!a == "x"', 'a = "x"']) expect(parseCondition(bad)).toBeNull();
  });
  it('confronta testi, numeri e date', () => {
    const r = row({ t: 'Torino', n: '1.200,50', d: '2026-03-01', code: '001', e: '' });
    const check = (c: string) => test(parseCondition(c)!, r, 'it');
    expect(check('t == "torino"')).toBe(true);
    expect(check('t != "Roma"')).toBe(true);
    expect(check('t contains "ORI"')).toBe(true);
    expect(check('n > 1200')).toBe(true);
    expect(check('n <= 1200,5')).toBe(true);
    expect(check('d < "2026-04-01"')).toBe(true);
    expect(check('code == 1')).toBe(false);
    expect(check('t > 1')).toBe(false);
    expect(check('e < 1')).toBe(false);
    expect(check('!e')).toBe(true);
    expect(check('manca')).toBe(false);
  });
  it('blocchi annidati con else, senza lasciare righe vuote', () => {
    const t = 'A\r\n{{#if x}}\r\n  {{#if y}}\r\nsì\r\n  {{else}}\r\nno\r\n  {{/if}}\r\n{{/if}}\r\nB';
    expect(run(t, { x: '1', y: '1' })).toBe('A\nsì\nB');
    expect(run(t, { x: '1' })).toBe('A\nno\nB');
    expect(run(t, {})).toBe('A\nB');
    expect(run('a {{#if x}}b{{else}}c{{/if}} d', {})).toBe('a c d');
  });
  it('segnala gli errori con la riga del modello', () => {
    const err = (t: string) => {
      const p = parseTemplate(t);
      return p.ok ? null : [p.error.code, p.error.line];
    };
    expect(err('a\n{{#if x}}\nb')).toEqual(['unclosed', 2]);
    expect(err('{{#if x}}\n{{/if}}\n{{/if}}')).toEqual(['strayEnd', 3]);
    expect(err('{{else}}')).toEqual(['strayElse', 1]);
    expect(err('{{#if x}}{{else}}{{else}}{{/if}}')).toEqual(['strayElse', 1]);
    expect(err('{{#if }}{{/if}}')).toEqual(['badCondition', 1]);
    expect(err('{{#each x}}')).toEqual(['unknownTag', 1]);
    expect(err('{{#if x}}'.repeat(11))).toEqual(['tooDeep', 1]);
  });
});

describe('dati e file', () => {
  it('crea la tabella con nomi unici, righe corte e limite', () => {
    const t = toTable([['a', 'A', ''], ['1']], 'col');
    expect(t.headers).toEqual(['a', 'A (2)', 'col 3']);
    expect(t.rows[0].get('col 3')).toBe('');
    expect(toTable([['a'], ...Array(MAX_ROWS + 2).fill(['1'])], 'c').dropped).toBe(2);
    expect(toTable([], 'c').rows).toEqual([]);
  });
  it('elenca i campi sconosciuti, anche nelle condizioni', () => {
    expect(unknownFields(nodes('{{a}} {{#if Z}}{{b}}{{/if}} {{B}}'), ['A'])).toEqual(['Z', 'b']);
  });
  it('codifica i valori solo in HTML', () => {
    const n = nodes('<p>{{a}}</p>');
    expect(merge(n, [row({ a: '<&"' })], 'it', 'html')).toEqual(['<p>&lt;&amp;&quot;</p>']);
    expect(merge(n, [row({ a: '<&' })], 'it', 'txt')).toEqual(['<p><&</p>']);
  });
  it('si ferma oltre il limite di testo', () => {
    expect(merge(nodes('x'.repeat(50_000)), Array(201).fill(row({})), 'it', 'txt')).toBeNull();
  });
  it('unisce con il separatore scelto', () => {
    expect(joinDocuments(['a\n\n', 'b'], 'rule')).toBe('a\n\n---\n\nb');
    expect(joinDocuments(['a', 'b'], 'page')).toBe('a\n\fb');
  });
  it('nomi di file sicuri e unici', () => {
    const rows = [row({ n: 'a/b' }), row({ n: 'A/B' }), row({ n: '' })];
    expect(fileNames(nodes('{{n}}'), rows, 'it', 'md', 'doc')).toEqual(['a_b.md', 'A_B-2.md', 'doc-003.md']);
    expect(fileNames([], [row({})], 'en', 'txt', 'document')).toEqual(['document-001.txt']);
  });
});

describe('esempio', () => {
  it('in entrambe le lingue è valido e senza campi sconosciuti', () => {
    for (const lang of ['it', 'en'] as const) {
      const d = MMG_DICTIONARIES[lang] as Record<string, string>;
      const data = d['mmg.example.csv'].split('\n').map((l) => l.split(lang === 'it' ? ';' : ','));
      const t = toTable(data, 'c');
      const n = nodes(d['mmg.example.template']);
      expect(unknownFields(n, t.headers)).toEqual([]);
      const [first, second] = merge(n, t.rows, lang, 'txt')!;
      expect(first).toContain(lang === 'it' ? 'due rate' : 'two instalments');
      expect(second).toContain(lang === 'it' ? 'non indicata' : 'not given');
    }
  });
});
