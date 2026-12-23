// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { compareVersions, compileGlob, expandBraces, formatRange, parseRange, parseVersion, testGlob, testSemver, type GlobOptions } from './glob-semver-tester';

const OPT: GlobOptions = { dot: false, ignoreCase: false, gitignore: false };
const g = (pattern: string, path: string, o: Partial<GlobOptions> = {}): boolean => {
  const m = compileGlob(pattern, { ...OPT, ...o });
  if (!m.ok) throw new Error('pattern non valido: ' + m.error);
  return m.value.test(path);
};
const norm = (r: string): string => {
  const p = parseRange(r);
  if (!p.ok) throw new Error('intervallo non valido: ' + r);
  return formatRange(p.value);
};
const sat = (range: string, v: string, pre = false): boolean => {
  const r = testSemver(range, v, pre);
  if (!r.ok) throw new Error('intervallo non valido: ' + range);
  return r.value.rows[0].match;
};

describe('glob', () => {
  it('* non attraversa le cartelle', () => {
    expect(g('*.ts', 'a.ts')).toBe(true);
    expect(g('*.ts', 'src/a.ts')).toBe(false);
    expect(g('src/*.ts', 'src/a.ts')).toBe(true);
    expect(g('src/*.ts', 'src/x/a.ts')).toBe(false);
  });
  it('** attraversa le cartelle', () => {
    expect(g('**/*.ts', 'a.ts')).toBe(true);
    expect(g('**/*.ts', 'src/x/a.ts')).toBe(true);
    expect(g('src/**/a.ts', 'src/a.ts')).toBe(true);
    expect(g('src/**/a.ts', 'src/x/y/a.ts')).toBe(true);
    expect(g('src/**', 'src/x/y.ts')).toBe(true);
    expect(g('src/**', 'src')).toBe(false);
    expect(g('a**b', 'a/b')).toBe(false);
  });
  it('? [abc] [a-z] [!a]', () => {
    expect(g('file?.txt', 'file1.txt')).toBe(true);
    expect(g('file?.txt', 'file10.txt')).toBe(false);
    expect(g('file?.txt', 'file/.txt')).toBe(false);
    expect(g('[abc].js', 'b.js')).toBe(true);
    expect(g('[abc].js', 'd.js')).toBe(false);
    expect(g('[a-c]1', 'b1')).toBe(true);
    expect(g('[!a-c]1', 'd1')).toBe(true);
    expect(g('[^a-c]1', 'a1')).toBe(false);
    expect(g('[]]x', ']x')).toBe(true);
  });
  it('graffe e intervalli numerici', () => {
    expect(expandBraces('a.{js,ts}')).toEqual({ ok: true, value: ['a.js', 'a.ts'] });
    expect(expandBraces('{a,b{c,d}}')).toEqual({ ok: true, value: ['a', 'bc', 'bd'] });
    expect(expandBraces('{1..3}')).toEqual({ ok: true, value: ['1', '2', '3'] });
    expect(expandBraces('x{a}y')).toEqual({ ok: true, value: ['x{a}y'] });
    expect(g('*.{js,ts}', 'a.ts')).toBe(true);
    expect(g('*.{js,ts}', 'a.css')).toBe(false);
    expect(g('v{1..3}.txt', 'v2.txt')).toBe(true);
    expect(g('v{1..3}.txt', 'v4.txt')).toBe(false);
  });
  it('troppe alternative nelle graffe: errore', () => {
    expect(expandBraces('{1..5000}')).toEqual({ ok: false, error: 'braces' });
    expect(expandBraces('{1..30}{1..30}{1..30}')).toEqual({ ok: false, error: 'braces' });
  });
  it('negazione con !', () => {
    expect(g('!*.ts', 'a.ts')).toBe(false);
    expect(g('!*.ts', 'a.js')).toBe(true);
    expect(g('\\!a', '!a')).toBe(true);
  });
  it('file nascosti: solo con dot', () => {
    expect(g('*', '.env')).toBe(false);
    expect(g('*', '.env', { dot: true })).toBe(true);
    expect(g('.*', '.env')).toBe(true);
    expect(g('**/*.js', '.git/a.js')).toBe(false);
    expect(g('**/*.js', '.git/a.js', { dot: true })).toBe(true);
  });
  it('maiuscole e minuscole', () => {
    expect(g('*.TS', 'a.ts')).toBe(false);
    expect(g('*.TS', 'a.ts', { ignoreCase: true })).toBe(true);
  });
  it('modo gitignore', () => {
    const o = { gitignore: true };
    expect(g('node_modules', 'a/b/node_modules/x.js', o)).toBe(true);
    expect(g('*.log', 'logs/a.log', o)).toBe(true);
    expect(g('/build', 'build/a.js', o)).toBe(true);
    expect(g('/build', 'src/build/a.js', o)).toBe(false);
    expect(g('docs/*.md', 'docs/a.md', o)).toBe(true);
    expect(g('docs/*.md', 'x/docs/a.md', o)).toBe(false);
    expect(g('tmp/', 'tmp/a', o)).toBe(true);
    expect(g('tmp/', 'tmp', o)).toBe(false);
    expect(g('tmp/', 'tmp/', o)).toBe(true);
    expect(g('.env', '.env', o)).toBe(true);
  });
  it('percorsi: ./ iniziale, backslash, doppie barre', () => {
    expect(g('src/*.ts', './src/a.ts')).toBe(true);
    expect(g('src/*.ts', 'src\\a.ts')).toBe(true);
    expect(g('src/*.ts', 'src//a.ts')).toBe(true);
  });
  it('errori', () => {
    expect(compileGlob('', OPT)).toEqual({ ok: false, error: 'empty' });
    expect(compileGlob('!', OPT)).toEqual({ ok: false, error: 'empty' });
    expect(compileGlob('[z-a]', OPT)).toEqual({ ok: false, error: 'range' });
    expect(compileGlob('a'.repeat(301), OPT)).toEqual({ ok: false, error: 'long' });
    expect(g('a[b', 'a[b')).toBe(true);
  });
  it('pattern patologico: risposta immediata', () => {
    const t = performance.now();
    expect(g('*a*a*a*a*a*a*a*a*b', 'a'.repeat(900))).toBe(false);
    expect(performance.now() - t).toBeLessThan(1000);
  });
  it('elenco di percorsi', () => {
    const r = testGlob('*.md', 'a.md\n\n  b.txt \r\nc.md', OPT);
    expect(r.ok && r.value.rows.map((x) => x.match)).toEqual([true, false, true]);
    expect(r.ok && r.value.truncated).toBe(false);
  });
});

describe('semver: versioni e precedenza', () => {
  it('parsing', () => {
    expect(parseVersion('v1.2.3-beta.1+build')).toEqual({ major: 1, minor: 2, patch: 3, pre: ['beta', 1] });
    expect(parseVersion('1.2')).toBeNull();
    expect(parseVersion('01.2.3')).toBeNull();
    expect(parseVersion('1.2.3-01')).toBeNull();
    expect(parseVersion('a.b.c')).toBeNull();
  });
  it('ordine della specifica semver.org', () => {
    const order = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0'];
    for (let i = 0; i + 1 < order.length; i++) {
      expect(compareVersions(parseVersion(order[i])!, parseVersion(order[i + 1])!)).toBe(-1);
      expect(compareVersions(parseVersion(order[i + 1])!, parseVersion(order[i])!)).toBe(1);
    }
    expect(compareVersions(parseVersion('1.0.0+a')!, parseVersion('1.0.0+b')!)).toBe(0);
    expect(compareVersions(parseVersion('1.9.0')!, parseVersion('1.10.0')!)).toBe(-1);
  });
});

describe('semver: normalizzazione (README di node-semver)', () => {
  const cases: [string, string][] = [
    ['^1.2.3', '>=1.2.3 <2.0.0-0'],
    ['^1.2.x', '>=1.2.0 <2.0.0-0'],
    ['^0.0.x', '>=0.0.0 <0.1.0-0'],
    ['^0.0', '>=0.0.0 <0.1.0-0'],
    ['^1.x', '>=1.0.0 <2.0.0-0'],
    ['^0.x', '>=0.0.0 <1.0.0-0'],
    ['^0.2.3', '>=0.2.3 <0.3.0-0'],
    ['^0.0.3', '>=0.0.3 <0.0.4-0'],
    ['^1.2.3-beta.2', '>=1.2.3-beta.2 <2.0.0-0'],
    ['^0.0.3-beta', '>=0.0.3-beta <0.0.4-0'],
    ['~1.2.3', '>=1.2.3 <1.3.0-0'],
    ['~1.2', '>=1.2.0 <1.3.0-0'],
    ['~1', '>=1.0.0 <2.0.0-0'],
    ['~0.2.3', '>=0.2.3 <0.3.0-0'],
    ['~0', '>=0.0.0 <1.0.0-0'],
    ['~>1.2', '>=1.2.0 <1.3.0-0'],
    ['1.2.x', '>=1.2.0 <1.3.0-0'],
    ['1.x', '>=1.0.0 <2.0.0-0'],
    ['1', '>=1.0.0 <2.0.0-0'],
    ['1.2.3', '1.2.3'],
    ['=1.2.3', '1.2.3'],
    ['*', '*'],
    ['', '*'],
    ['x', '*'],
    ['>=1.2.3 <2.0.0', '>=1.2.3 <2.0.0'],
    ['>= 1.2.3  < 2.0.0', '>=1.2.3 <2.0.0'],
    ['1.2.3 - 2.3.4', '>=1.2.3 <=2.3.4'],
    ['1.2 - 2.3.4', '>=1.2.0 <=2.3.4'],
    ['1.2.3 - 2.3', '>=1.2.3 <2.4.0-0'],
    ['1.2.3 - 2', '>=1.2.3 <3.0.0-0'],
    ['>1.2', '>=1.3.0'],
    ['>1', '>=2.0.0'],
    ['>=1.2', '>=1.2.0'],
    ['<1.2', '<1.2.0-0'],
    ['<=1.2', '<1.3.0-0'],
    ['<=1', '<2.0.0-0'],
    ['<1', '<1.0.0-0'],
    ['1.x || >=3.0.0', '>=1.0.0 <2.0.0-0 || >=3.0.0'],
    ['>1.2.3', '>1.2.3'],
    ['<=1.2.3', '<=1.2.3'],
  ];
  for (const [input, out] of cases) it(`"${input}" → ${out}`, () => expect(norm(input)).toBe(out));
  it('intervalli non validi', () => {
    for (const bad of ['^', 'abc', '1.2.3.4', '>=', '1.2.3 -', '^1.2.3-01', '>>1.0.0']) expect(parseRange(bad)).toEqual({ ok: false, error: 'range' });
    expect(parseRange('1'.repeat(501))).toEqual({ ok: false, error: 'long' });
  });
});

describe('semver: satisfies', () => {
  it('caret', () => {
    expect(sat('^1.2.3', '1.2.3')).toBe(true);
    expect(sat('^1.2.3', '1.9.9')).toBe(true);
    expect(sat('^1.2.3', '2.0.0')).toBe(false);
    expect(sat('^1.2.3', '1.2.2')).toBe(false);
    expect(sat('^0.2.3', '0.2.9')).toBe(true);
    expect(sat('^0.2.3', '0.3.0')).toBe(false);
    expect(sat('^0.0.3', '0.0.3')).toBe(true);
    expect(sat('^0.0.3', '0.0.4')).toBe(false);
  });
  it('tilde e x-range', () => {
    expect(sat('~1.2.3', '1.2.9')).toBe(true);
    expect(sat('~1.2.3', '1.3.0')).toBe(false);
    expect(sat('~1', '1.9.0')).toBe(true);
    expect(sat('1.x', '1.5.5')).toBe(true);
    expect(sat('1.x', '2.0.0')).toBe(false);
    expect(sat('1.2.*', '1.2.10')).toBe(true);
    expect(sat('*', '99.0.0')).toBe(true);
  });
  it('confronti e OR', () => {
    expect(sat('>=1 <2', '1.5.0')).toBe(true);
    expect(sat('>=1 <2', '2.0.0')).toBe(false);
    expect(sat('>1.2.3', '1.2.3')).toBe(false);
    expect(sat('>1.2', '1.2.9')).toBe(false);
    expect(sat('>1.2', '1.3.0')).toBe(true);
    expect(sat('<=1.2', '1.2.9')).toBe(true);
    expect(sat('<=1.2', '1.3.0')).toBe(false);
    expect(sat('1.2.3 - 2.3.4', '2.3.4')).toBe(true);
    expect(sat('1.2.3 - 2.3', '2.3.9')).toBe(true);
    expect(sat('1.2.3 - 2.3', '2.4.0')).toBe(false);
    expect(sat('^1.2.0 || ^3.0.0', '3.1.0')).toBe(true);
    expect(sat('^1.2.0 || ^3.0.0', '2.0.0')).toBe(false);
  });
  it('prerelease: solo sulla stessa terna', () => {
    expect(sat('^1.2.3', '1.2.4-beta.1')).toBe(false);
    expect(sat('^1.2.3', '1.2.4-beta.1', true)).toBe(true);
    expect(sat('^1.2.3-beta.2', '1.2.3-beta.4')).toBe(true);
    expect(sat('^1.2.3-beta.2', '1.2.3-beta.1')).toBe(false);
    expect(sat('^1.2.3-beta.2', '1.2.3')).toBe(true);
    expect(sat('^1.2.3-beta.2', '1.2.4-beta.2')).toBe(false);
    expect(sat('^1.2.3-beta.2', '2.0.0-alpha')).toBe(false);
    expect(sat('*', '1.0.0-alpha')).toBe(false);
    expect(sat('>=1.0.0', '2.0.0-rc.1')).toBe(false);
  });
});

describe('semver: elenco', () => {
  it('versione massima, minima e motivi', () => {
    const r = testSemver('^1.2.3', '1.2.2\n1.2.3\n1.4.0\n1.5.0-beta.1\n2.0.0\nabc\nv1.9.1', false);
    if (!r.ok) throw new Error('errore');
    expect(r.value.normalized).toBe('>=1.2.3 <2.0.0-0');
    expect(r.value.rows.map((x) => x.match)).toEqual([false, true, true, false, false, false, true]);
    expect(r.value.max).toEqual({ major: 1, minor: 9, patch: 1, pre: [] });
    expect(r.value.min).toEqual({ major: 1, minor: 2, patch: 3, pre: [] });
    expect(r.value.rows[0].reasons).toEqual([{ kind: 'cmp', comparator: '>=1.2.3' }]);
    expect(r.value.rows[3].reasons).toEqual([{ kind: 'pre' }]);
    expect(r.value.rows[4].reasons).toEqual([{ kind: 'cmp', comparator: '<2.0.0-0' }]);
    expect(r.value.rows[5].version).toBeNull();
  });
  it('nessuna corrispondenza: max nullo; un motivo per ogni insieme', () => {
    const r = testSemver('^1.0.0 || ^3.0.0', '2.0.0', false);
    if (!r.ok) throw new Error('errore');
    expect(r.value.max).toBeNull();
    expect(r.value.rows[0].reasons).toHaveLength(2);
  });
  it('intervallo non valido', () => {
    expect(testSemver('^^', '1.0.0', false)).toEqual({ ok: false, error: 'range' });
  });
});

describe('difetti corretti', () => {
  it('gitignore: le graffe sono letterali', () => {
    expect(g('*.{js,ts}', 'a.ts', { gitignore: true })).toBe(false);
    expect(g('*.{js,ts}', 'a.{js,ts}', { gitignore: true })).toBe(true);
  });
  it('graffe: lettere, zeri iniziali, alternative contate una volta', () => {
    expect(g('v{a..c}', 'vb')).toBe(true);
    expect(g('f{08..10}', 'f08')).toBe(true);
    expect(g('f{08..10}', 'f8')).toBe(false);
    expect(g('x{1..300}{a,b}', 'x300b')).toBe(true);
  });
  it('classi POSIX, trattino protetto e caratteri fuori dal BMP', () => {
    expect(g('[[:digit:]].txt', '7.txt')).toBe(true);
    expect(g('[[:digit:]].txt', 'd.txt')).toBe(false);
    expect(g('[![:alpha:]]', '1')).toBe(true);
    expect(g('[a\\-c]', 'b')).toBe(false);
    expect(g('a?b', 'a\u{1F600}b')).toBe(true);
  });
  it('prerelease solo dopo major.minor.patch (node-semver)', () => {
    expect(parseRange('1.2-beta').ok).toBe(false);
    expect(parseRange('^1-rc').ok).toBe(false);
  });
  it('con le prerelease incluse le versioni parziali partono da -0 (vettori di node-semver)', () => {
    const match = (range: string, v: string) => {
      const r = testSemver(range, v, true);
      return r.ok && r.value.rows[0].match;
    };
    expect(match('1.x', '1.0.0-pre')).toBe(true);
    expect(match('1 - 2', '1.0.0-pre')).toBe(true);
    expect(match('1 - 2', '2.0.0-pre')).toBe(true);
    expect(match('1 - 2', '3.0.0-pre')).toBe(false);
    expect(match('>=1.2', '1.2.0-rc.1')).toBe(true);
    expect(match('^1.2', '1.2.0-rc.1')).toBe(true);
  });
});
