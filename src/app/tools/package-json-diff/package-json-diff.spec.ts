// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  SAMPLE_NEW, SAMPLE_OLD, bumpOf, compareVersions, diff, mdCode, parseInput, parseVersion, rangeBase, rangeBump, summarize, toMarkdown,
  type Labels,
} from './package-json-diff';

const v = (s: string) => parseVersion(s)!;
const compare = (a: object, b: object, kind: 'package' | 'lock' = 'package') => diff(a as Record<string, unknown>, b as Record<string, unknown>, kind);
const short = (d: ReturnType<typeof diff>) => d.dependencies.map((x) => [x.name, x.change, x.from, x.to, x.jump, x.breaking]);

describe('SemVer', () => {
  it('segue la precedenza degli esempi di semver.org §11', () => {
    const order = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '2.0.0', '2.1.0', '2.1.1'];
    for (let i = 1; i < order.length; i++) {
      expect(compareVersions(v(order[i - 1]), v(order[i]))).toBe(-1);
      expect(compareVersions(v(order[i]), v(order[i - 1]))).toBe(1);
    }
    expect(compareVersions(v('1.0.0+a'), v('1.0.0+b'))).toBe(0);
    expect(compareVersions(v('99999999999999999998.0.0'), v('99999999999999999999.0.0'))).toBe(-1);
    for (const bad of ['1.0', '01.0.0', '1.0.0-', 'x']) expect(parseVersion(bad)).toBeNull();
  });

  it('classifica i salti, con 0.x trattato come major sul minor', () => {
    const b = (a: string, c: string) => [bumpOf(v(a), v(c)).jump, bumpOf(v(a), v(c)).direction, bumpOf(v(a), v(c)).breaking];
    expect(b('1.2.3', '2.0.0')).toEqual(['major', 'up', true]);
    expect(b('1.2.3', '1.3.0')).toEqual(['minor', 'up', false]);
    expect(b('0.2.3', '0.3.0')).toEqual(['minor', 'up', true]);
    expect(b('0.2.3', '0.2.4')).toEqual(['patch', 'up', false]);
    expect(b('0.0.3', '0.0.4')).toEqual(['patch', 'up', true]);
    expect(b('2.0.0', '1.9.9')).toEqual(['major', 'down', true]);
    expect(b('1.0.0-rc.1', '1.0.0')).toEqual(['prerelease', 'up', false]);
    expect(b('1.0.0', '1.0.0+2')).toEqual(['same', 'none', false]);
  });

  it('trova la versione di partenza degli intervalli npm', () => {
    const base = (r: string) => {
      const s = rangeBase(r);
      return s && `${s.version.major}.${s.version.minor}.${s.version.patch}${s.version.pre.length ? '-' + s.version.pre.join('.') : ''}${s.alias ? ' ' + s.alias : ''}`;
    };
    expect(['^1.2.3', '~1.2', '1.x', '>= 2.0.0 <3', '<3 >=2.1', '1.0.0 - 2.0.0', '^17.0.0 || ^18.2.0', 'v3', '1.0.0-beta.2', 'npm:@scope/x@^4.1.0', 'workspace:^1.5.0'].map(base))
      .toEqual(['1.2.3', '1.2.0', '1.0.0', '2.0.0', '2.1.0', '1.0.0', '18.2.0', '3.0.0', '1.0.0-beta.2', '4.1.0 @scope/x', '1.5.0']);
    for (const r of ['*', 'latest', '<2.0.0', 'file:../x', 'git+https://example.org/x.git#v1.0.0', 'workspace:*', 'owner/repo']) expect(base(r)).toBeNull();
    expect(rangeBump('^1.0.0', '~1.0.0').jump).toBe('same');
    expect(rangeBump('^1.0.0', 'npm:altro@^2.0.0').jump).toBe('other');
  });
});

describe('lettura', () => {
  it('riconosce i due formati e gli errori', () => {
    expect(parseInput('{"dependencies":{}}')).toMatchObject({ ok: true, kind: 'package' });
    expect(parseInput('\ufeff{"lockfileVersion":3,"packages":{}}')).toMatchObject({ ok: true, kind: 'lock' });
    for (const [text, error] of [['{', 'json'], ['[]', 'object'], ['{"lockfileVersion":1,"dependencies":{}}', 'oldLock'], ['{"a":1}', 'notPackage']]) {
      expect(parseInput(text)).toMatchObject({ ok: false, error });
    }
  });
});

describe('package.json', () => {
  it('confronta dipendenze, script, engines e versione', () => {
    const d = compare(JSON.parse(SAMPLE_OLD), JSON.parse(SAMPLE_NEW));
    expect(short(d)).toEqual([
      ['esbuild', 'updated', '^0.19.12', '^0.24.0', 'minor', true],
      ['express', 'updated', '^4.18.2', '^5.0.1', 'major', true],
      ['lodash', 'updated', '4.17.20', '4.17.21', 'patch', false],
      ['typescript', 'updated', '~5.2.2', '~5.6.3', 'minor', false],
      ['zod', 'updated', '^3.22.4', '^3.23.8', 'minor', false],
      ['date-fns', 'added', '', '^3.6.0', 'other', false],
      ['vitest', 'added', '', '^2.1.8', 'other', false],
      ['jest', 'removed', '^29.7.0', '', 'other', false],
      ['moment', 'removed', '^2.29.4', '', 'other', false],
    ]);
    expect(summarize(d)).toEqual({ added: 2, removed: 2, updated: 5, breaking: 2, other: 0 });
    expect(d.fields.map((f) => `${f.group}.${f.name}`)).toEqual(['scripts.build', 'scripts.test', 'engines.node', 'other.version']);
  });

  it('riconosce gli spostamenti di sezione e i nomi come __proto__', () => {
    const d = compare(JSON.parse('{"dependencies":{"a":"1.0.0","__proto__":"1.0.0"}}'), JSON.parse('{"devDependencies":{"a":"2.0.0"},"dependencies":{"constructor":"1.0.0"}}'));
    expect(d.dependencies.map((x) => [x.name, x.change])).toEqual([['a', 'moved'], ['constructor', 'added'], ['__proto__', 'removed']]);
    expect(d.dependencies[0]).toMatchObject({ fromSection: 'dependencies', section: 'devDependencies', breaking: true });
  });
});

describe('package-lock.json', () => {
  const lock = (packages: object) => ({ lockfileVersion: 3, packages: { '': { dependencies: { a: '^1' } }, ...packages } });

  it('raggruppa le copie per nome e segnala contenuti cambiati', () => {
    const before = lock({
      'node_modules/a': { version: '1.0.0' },
      'node_modules/b': { version: '2.0.0', integrity: 'sha512-x', dev: true },
      'node_modules/c': { version: '1.0.0' },
      'node_modules/w': { link: true, resolved: 'packages/w' },
      'packages/w': { version: '1.0.0' },
    });
    const after = lock({
      'node_modules/a': { version: '2.0.0' },
      'node_modules/b': { version: '2.0.0', integrity: 'sha512-y', dev: true },
      'node_modules/c': { version: '1.0.0' },
      'node_modules/a/node_modules/c': { version: '1.1.0' },
      'node_modules/@s/d': { version: '0.1.0' },
    });
    const d = compare(before, after, 'lock');
    expect(short(d)).toEqual([
      ['a', 'updated', '1.0.0', '2.0.0', 'major', true],
      ['b', 'content', '2.0.0', '2.0.0', 'other', false],
      ['@s/d', 'added', '', '0.1.0', 'other', false],
      ['c', 'copies', '1.0.0', '1.0.0, 1.1.0', 'other', false],
    ]);
    expect(d.dependencies[0].direct).toBe(true);
    expect(d.dependencies[1].section).toBe('dev');
  });

  it('usa il nome vero degli alias', () => {
    const d = compare(lock({}), lock({ 'node_modules/x': { name: 'vero', version: '1.0.0' } }), 'lock');
    expect(d.dependencies[0].name).toBe('vero');
  });
});

describe('Markdown', () => {
  const labels: Labels = {
    title: 'T', breakingTitle: 'B', depsTitle: 'D', fieldsTitle: 'F', none: 'nessuna', columns: ['n', 'c', 'da', 'a', 's'],
    change: (d) => d.change, section: (d) => d.section, group: { scripts: 'script', engines: 'engine', other: 'campo' },
  };

  it('protegge barre, backtick e menzioni', () => {
    expect(mdCode('a|b')).toBe('`a\\|b`');
    expect(mdCode('echo `x`')).toBe('`` echo `x` ``');
    const md = toMarkdown(compare({ dependencies: {} }, { dependencies: { '@types/node': '1.0.0' }, scripts: { a: 'x || y\nz' } }), labels);
    expect(md).toContain('| `@types/node` | added |  | `1.0.0` | dependencies |');
    expect(md).toContain('| script `a` |  | `x \\|\\| y z` |');
    expect(md).not.toContain('### B');
  });

  it('dice quando non cambia niente', () => {
    expect(toMarkdown(compare({ name: 'a' }, { name: 'a' }), labels)).toBe('## T\n\nnessuna\n');
  });
});
