// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { analyzeList, analyzeSelector, compareSpec, formatSpec, MAX_SELECTORS, rank, splitTop, type Spec } from './css-specificity';

const spec = (s: string): Spec | string => {
  const a = analyzeSelector(s);
  return a.ok ? a.spec : a.error;
};

describe('css-specificity', () => {
  it.each<[string, Spec]>([
    // esempi di Selectors Level 4, sezione «Calculating a selector's specificity»
    ['*', [0, 0, 0]],
    ['LI', [0, 0, 1]],
    ['UL LI', [0, 0, 2]],
    ['UL OL+LI', [0, 0, 3]],
    ['H1 + *[REL=up]', [0, 1, 1]],
    ['UL OL LI.red', [0, 1, 3]],
    ['LI.red.level', [0, 2, 1]],
    ['#x34y', [1, 0, 0]],
    ['#s12:not(FOO)', [1, 0, 1]],
    ['.foo :is(.bar, #baz)', [1, 1, 0]],
    [':is(em, #foo)', [1, 0, 0]],
    [':not(em, strong#foo)', [1, 0, 1]],
    [':nth-child(even of li, .item)', [0, 2, 0]],
  ])('%s', (selector, expected) => {
    expect(spec(selector)).toEqual(expected);
  });

  it.each<[string, Spec]>([
    [':where(#a, .b) p', [0, 0, 1]],
    ['a:has(> img.big)', [0, 1, 2]],
    ['li:nth-child(2n + 1)', [0, 1, 1]],
    ['li:nth-last-child(-n+3 of .a.b)', [0, 3, 1]],
    ['p::before', [0, 0, 2]],
    ['p:after', [0, 0, 2]],
    ['a:hover:focus-visible', [0, 2, 1]],
    [':host(.x) ::slotted(span)', [0, 2, 2]],
    ['svg|a', [0, 0, 1]],
    ['*|*', [0, 0, 0]],
    ['.\\31 23', [0, 1, 0]],
    ['.w-1\\/2.md\\:flex', [0, 2, 0]],
    ['[data-x="a, b)"] i', [0, 1, 1]],
    [':not(:not(#a))', [1, 0, 0]],
    ['::view-transition-group(*)', [0, 0, 0]],
    ['col || td', [0, 0, 2]],
    ['& .a', [0, 1, 0]],
    [':lang(it)', [0, 1, 0]],
  ])('%s', (selector, expected) => {
    expect(spec(selector)).toEqual(expected);
  });

  it.each([
    ['', 'empty'],
    ['a >', 'combinator'],
    ['> a', 'combinator'],
    ['a > > b', 'combinator'],
    ['.1a', 'ident'],
    ['#', 'ident'],
    ['a..b', 'ident'],
    [':not(.a', 'unclosed'],
    ['[href="x]', 'unclosed'],
    ['[=a]', 'syntax'],
    [':not()', 'empty'],
    ['a { color: red }', 'syntax'],
    [':nth-child(foo)', 'syntax'],
    ['a)', 'syntax'],
  ])('errore per %s', (selector, error) => {
    expect(spec(selector)).toBe(error);
  });

  it('limita l’annidamento', () => {
    expect(spec(':is('.repeat(30) + 'a' + ')'.repeat(30))).toBe('deep');
  });

  it('spiega le parti e l’argomento decisivo', () => {
    const a = analyzeSelector('nav :is(.a, #b)');
    expect(a.ok && a.parts.map((p) => [p.text, p.kind, p.best])).toEqual([
      ['nav', 'type', undefined],
      [':is(.a, #b)', 'is', '#b'],
    ]);
  });

  it('divide solo al primo livello e toglie i commenti', () => {
    expect(splitTop('a:is(b, c), [t="1,2"]', ',')).toEqual(['a:is(b, c)', ' [t="1,2"]']);
    const r = analyzeList('/* titolo */ a, .b\n\n#c /* x, y */');
    expect(r.items.map((i) => i.selector)).toEqual(['a', '.b', '#c']);
    expect(r.truncated).toBe(false);
    expect(analyzeList('a,'.repeat(MAX_SELECTORS + 1)).truncated).toBe(true);
  });

  it('ordina per specificità e a parità vince l’ultimo', () => {
    const { items } = analyzeList('.a\n#b\n..\n.c');
    expect(rank(items, 'spec').map((r) => [r.selector, r.n, r.wins])).toEqual([['#b', 2, true], ['.c', 4, false], ['.a', 1, false]]);
    expect(rank(items, 'input').map((r) => r.selector)).toEqual(['.a', '#b', '.c']);
    expect(rank(analyzeList('.a, .b').items, 'input').map((r) => r.wins)).toEqual([false, true]);
  });

  it('confronta colonna per colonna senza riporti', () => {
    expect(compareSpec([0, 1, 0], [0, 0, 99])).toBeGreaterThan(0);
    expect(formatSpec([1, 2, 3])).toBe('(1, 2, 3)');
  });
});
