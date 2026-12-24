// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  TooLong, Unsupported, complement, generateCandidates, mutate, parsePattern, seeded, syntaxError, verify, visible, type Flags, type Verdict,
} from './regex-string-generator';

const NONE: Flags = { i: false, s: false, u: false };

/** Quante candidate sono accettate dalla RegExp vera, con la stringa intera. */
function run(source: string, flags: Flags = NONE, count = 20): { all: string[]; good: string[] } {
  const all = generateCandidates(parsePattern(source, flags), seeded('prova'), count, 5);
  const good: string[] = [];
  verify({ source, flags, full: true, match: all, miss: [] }, (v) => v.ok && good.push(all[v.index]));
  return { all, good };
}

describe('generazione', () => {
  it('produce solo stringhe accettate per la sintassi senza asserzioni nel mezzo', () => {
    const patterns = [
      'abc', '\\d{3}-\\d{4}', '[A-Z]{2}\\d+[^a-z]', '(foo|bar|baz)?x*', '(\\w+)@(\\w+)\\.\\1', '(?<q>["\'])[^"\']*\\k<q>', '^a.c$', '\\s\\S\\W\\D',
      '[\\d\\-_.]+', '[a\\-z]{4}', 'a{2,}b{0,3}?', '\\x41\\u0042\\cJ\\t\\0', '\\1(a)', '((a)|b)\\2', 'x{,3}', '{a}]', '[^]', '\\/\\.\\*', '(?:ab){3}', '[--z]', '\\q',
    ];
    for (const p of patterns) {
      expect(syntaxError(p, NONE)).toBe('');
      const { all, good } = run(p);
      expect({ p, rejected: all.filter((s) => !good.includes(s)) }).toEqual({ p, rejected: [] });
      expect(good.length).toBeGreaterThan(0);
    }
  });

  it('rispetta i flag i, s e u', () => {
    expect(run('abc', { i: true, s: false, u: false }).all.length).toBeGreaterThan(1);
    expect(run('a.b', { i: false, s: true, u: false }).good.length).toBeGreaterThan(5);
    const emoji = run('[😀-😂]{2}\\u{1F600}', { i: false, s: false, u: true });
    expect(emoji.good).toEqual(emoji.all);
    const pair = run('\\ud83d\\ude00+', { i: false, s: false, u: true });
    expect(pair.all).toContain('😀');
  });

  it('mette prima i casi al minimo e al massimo', () => {
    const { all } = run('a{2,9}');
    expect(all.slice(0, 2)).toEqual(['aa', 'aaaaaaaaa']);
  });

  it('con lo stesso seme dà le stesse stringhe', () => {
    const ast = parsePattern('[a-z]{8}', NONE);
    expect(generateCandidates(ast, seeded('x'), 5, 5)).toEqual(generateCandidates(ast, seeded('x'), 5, 5));
    expect(generateCandidates(ast, seeded('x'), 5, 5)).not.toEqual(generateCandidates(ast, seeded('y'), 5, 5));
  });

  it('le asserzioni nel mezzo vengono filtrate dalla verifica', () => {
    expect(run('a^b').good).toEqual([]);
    const words = run('a[ -]?\\bb');
    expect(words.good).not.toContain('ab');
    expect(words.good.length).toBeGreaterThan(0);
  });

  it('dichiara ciò che non sa generare', () => {
    const reason = (p: string, flags = NONE): string => {
      try {
        parsePattern(p, flags);
        return '';
      } catch (e) {
        return (e as Unsupported).reason;
      }
    };
    for (const p of ['a(?=b)', '(?!a)', '(?<=a)b', '(?<!a)b']) expect(reason(p)).toBe('lookaround');
    expect(reason('\\p{L}', { i: false, s: false, u: true })).toBe('unicodeProperty');
    expect(reason('\\2(a)')).toBe('octal');
    expect(reason('('.repeat(200) + ')'.repeat(200))).toBe('deep');
  });

  it('si ferma sulle ripetizioni enormi e gestisce l’insieme vuoto', () => {
    expect(() => run('a{100000}')).toThrow(TooLong);
    expect(() => run('((){1000}){1000}')).toThrow(TooLong);
    expect(run('a[]').all).toEqual([]);
  });
});

describe('variazioni e verifica', () => {
  it('trova stringhe che non corrispondono', () => {
    const misses = mutate(['123', '456'], seeded('m'), 10);
    const out: Verdict[] = [];
    verify({ source: '\\d{3}', flags: NONE, full: true, match: [], miss: misses.map((m) => m.value) }, (v) => out.push(v));
    const rejected = out.filter((v) => !v.ok).map((v) => misses[v.index]);
    expect(rejected.length).toBeGreaterThanOrEqual(10);
    expect(rejected[0]).toEqual({ value: '', change: 'empty', at: 0 });
    expect(new Set(misses.map((m) => m.value)).size).toBe(misses.length);
  });

  it('distingue la stringa intera dalla ricerca dentro il testo', () => {
    const verdicts = (full: boolean): boolean[] => {
      const out: boolean[] = [];
      verify({ source: 'a|b', flags: NONE, full, match: ['xa', 'b'], miss: [] }, (v) => out.push(v.ok));
      return out;
    };
    expect(verdicts(true)).toEqual([false, true]);
    expect(verdicts(false)).toEqual([true, true]);
  });

  it('calcola il complemento e rende visibili i caratteri invisibili', () => {
    expect(complement([[1, 2], [5, 9]], 10)).toEqual([[0, 0], [3, 4], [10, 10]]);
    expect(visible('a\n\t\u0001\u200b b')).toBe('a\\n\\t\\u0001\\u200b b');
    expect(syntaxError('(', NONE)).not.toBe('');
  });
});
