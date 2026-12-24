// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Confronto di due package.json, o di due package-lock.json (lockfileVersion 2 e 3), con precedenza SemVer (semver.org §11).

export const MAX_CHARS = 5 * 1024 * 1024;

export interface Version {
  major: string;
  minor: string;
  patch: string;
  pre: string[];
}

const SEMVER = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function parseVersion(text: string): Version | null {
  const m = SEMVER.exec(text.trim());
  return m ? { major: m[1], minor: m[2], patch: m[3], pre: m[4] ? m[4].split('.') : [] } : null;
}

/** Numeri senza zeri iniziali di qualunque lunghezza: prima conta quante cifre sono. */
function compareNumbers(a: string, b: string): number {
  return a.length !== b.length ? Math.sign(a.length - b.length) : a < b ? -1 : a > b ? 1 : 0;
}

function compareIdentifiers(a: string, b: string): number {
  const na = /^\d+$/.test(a);
  const nb = /^\d+$/.test(b);
  if (na && nb) return compareNumbers(a.replace(/^0+(?=\d)/, ''), b.replace(/^0+(?=\d)/, ''));
  if (na !== nb) return na ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Precedenza secondo semver.org §11: i metadati di build non contano. */
export function compareVersions(a: Version, b: Version): number {
  const core = compareNumbers(a.major, b.major) || compareNumbers(a.minor, b.minor) || compareNumbers(a.patch, b.patch);
  if (core) return core;
  if (!a.pre.length || !b.pre.length) return a.pre.length ? -1 : b.pre.length ? 1 : 0;
  for (let i = 0; i < Math.min(a.pre.length, b.pre.length); i++) {
    const c = compareIdentifiers(a.pre[i], b.pre[i]);
    if (c) return c;
  }
  return Math.sign(a.pre.length - b.pre.length);
}

export interface Spec {
  /** La più bassa versione ammessa (la più alta fra le alternative con ||). */
  version: Version;
  /** Alias `npm:nome@intervallo`, altrimenti stringa vuota. */
  alias: string;
}

/** Versione di partenza di un intervallo npm; null per tag, percorsi, git, URL, workspace e «*». */
export function rangeBase(range: string): Spec | null {
  let text = range.trim();
  let alias = '';
  const aliased = /^npm:(@?[^@]+)(?:@(.*))?$/.exec(text);
  if (aliased) {
    alias = aliased[1];
    text = aliased[2] ?? '';
  }
  text = text.replace(/^workspace:/, '');
  let best: Version | null = null;
  for (const alternative of text.split('||')) {
    // «1.2.3 - 2.0.0»: conta l'estremo di sinistra; «>= 1.0» ha lo spazio dopo l'operatore
    const comparators = alternative.trim().replace(/\s+-\s+.*$/, '').replace(/([<>]=?|[\^~=])\s+/g, '$1').split(/\s+/);
    const lower = comparators.find((c) => !c.startsWith('<'));
    if (!lower) continue;
    const m = /^(?:\^|~>?|>=?|=)?v?(\d+)(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(lower);
    if (!m) continue;
    const num = (v: string | undefined): string => (v === undefined || !/^\d/.test(v) ? '0' : v.replace(/^0+(?=\d)/, ''));
    const version = { major: num(m[1]), minor: num(m[2]), patch: num(m[3]), pre: m[4] ? m[4].slice(1).split('.') : [] };
    if (!best || compareVersions(version, best) > 0) best = version;
  }
  return best ? { version: best, alias } : null;
}

export type Jump = 'major' | 'minor' | 'patch' | 'prerelease' | 'same' | 'other';

export interface Bump {
  jump: Jump;
  direction: 'up' | 'down' | 'none';
  /** Può rompere il codice: salto di major, oppure di minor (o patch su 0.0.x) con major 0. */
  breaking: boolean;
}

export function bumpOf(from: Version, to: Version): Bump {
  const order = compareVersions(from, to);
  if (order === 0) return { jump: 'same', direction: 'none', breaking: false };
  const jump: Jump = from.major !== to.major ? 'major' : from.minor !== to.minor ? 'minor' : from.patch !== to.patch ? 'patch' : 'prerelease';
  const zero = from.major === '0' && to.major === '0';
  const breaking = jump === 'major' || (zero && (jump === 'minor' || (jump === 'patch' && from.minor === '0')));
  return { jump, direction: order < 0 ? 'up' : 'down', breaking };
}

/** Salto fra due intervalli scritti in un package.json. */
export function rangeBump(from: string, to: string): Bump {
  const a = rangeBase(from);
  const b = rangeBase(to);
  if (!a || !b || a.alias !== b.alias) return { jump: 'other', direction: 'none', breaking: false };
  return bumpOf(a.version, b.version);
}

// --- lettura --------------------------------------------------------------------------------------------------

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export const SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const;
export type Section = (typeof SECTIONS)[number];

export type InputError = 'json' | 'object' | 'oldLock' | 'notPackage' | 'size';
export type Parsed = { ok: true; kind: 'package' | 'lock'; data: Obj } | { ok: false; error: InputError; detail: string };

export function parseInput(text: string): Parsed {
  const fail = (error: InputError, detail = ''): Parsed => ({ ok: false, error, detail });
  if (text.length > MAX_CHARS) return fail('size');
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\ufeff/, ''));
  } catch (e) {
    return fail('json', e instanceof Error ? e.message : '');
  }
  if (!isObject(data)) return fail('object');
  if (Object.hasOwn(data, 'lockfileVersion')) {
    return isObject(data['packages']) ? { ok: true, kind: 'lock', data } : fail('oldLock', String(data['lockfileVersion']));
  }
  const known = [...SECTIONS, 'name', 'version', 'scripts', 'engines'];
  return known.some((k) => Object.hasOwn(data as object, k)) ? { ok: true, kind: 'package', data } : fail('notPackage');
}

function strings(value: unknown): Map<string, string> {
  if (!isObject(value)) return new Map();
  return new Map(Object.entries(value).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
}

// --- confronto ------------------------------------------------------------------------------------------------

export interface Dependency extends Bump {
  name: string;
  change: 'added' | 'removed' | 'updated' | 'moved' | 'copies' | 'content';
  from: string;
  to: string;
  /** Sezione del package.json (quella nuova, se spostata); nel lock: "dev" o vuoto. */
  section: string;
  fromSection: string;
  /** Nel lock: dipendenza dichiarata dal progetto. */
  direct: boolean;
}

export interface FieldChange {
  group: 'scripts' | 'engines' | 'other';
  name: string;
  from: string | null;
  to: string | null;
}

export interface Diff {
  kind: 'package' | 'lock';
  dependencies: Dependency[];
  fields: FieldChange[];
}

const NO_BUMP: Bump = { jump: 'other', direction: 'none', breaking: false };

function fieldChanges(group: FieldChange['group'], a: Map<string, string>, b: Map<string, string>): FieldChange[] {
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((k) => a.get(k) !== b.get(k))
    .sort()
    .map((name) => ({ group, name, from: a.get(name) ?? null, to: b.get(name) ?? null }));
}

function diffPackage(a: Obj, b: Obj): Diff {
  const out: Dependency[] = [];
  const removed: { name: string; section: Section; range: string }[] = [];
  const added: { name: string; section: Section; range: string }[] = [];
  for (const section of SECTIONS) {
    const before = strings(a[section]);
    const after = strings(b[section]);
    for (const [name, from] of before) {
      const to = after.get(name);
      if (to === undefined) removed.push({ name, section, range: from });
      else if (to !== from) out.push({ name, change: 'updated', from, to, section, fromSection: section, direct: true, ...rangeBump(from, to) });
    }
    for (const [name, range] of after) if (!before.has(name)) added.push({ name, section, range });
  }
  // lo stesso nome tolto da una sezione e aggiunto in un'altra è uno spostamento
  for (const r of removed) {
    const at = added.findIndex((x) => x.name === r.name);
    if (at < 0) {
      out.push({ name: r.name, change: 'removed', from: r.range, to: '', section: r.section, fromSection: r.section, direct: true, ...NO_BUMP });
      continue;
    }
    const [x] = added.splice(at, 1);
    const bump = r.range === x.range ? { jump: 'same' as const, direction: 'none' as const, breaking: false } : rangeBump(r.range, x.range);
    out.push({ name: r.name, change: 'moved', from: r.range, to: x.range, section: x.section, fromSection: r.section, direct: true, ...bump });
  }
  for (const x of added) out.push({ name: x.name, change: 'added', from: '', to: x.range, section: x.section, fromSection: '', direct: true, ...NO_BUMP });
  const other = (o: Obj): Map<string, string> => strings(Object.fromEntries(['name', 'version', 'type', 'packageManager'].filter((k) => Object.hasOwn(o, k)).map((k) => [k, o[k]])));
  return {
    kind: 'package',
    dependencies: out,
    fields: [
      ...fieldChanges('scripts', strings(a['scripts']), strings(b['scripts'])),
      ...fieldChanges('engines', strings(a['engines']), strings(b['engines'])),
      ...fieldChanges('other', other(a), other(b)),
    ],
  };
}

interface Locked {
  /** versione -> impronta del contenuto */
  versions: Map<string, string>;
  dev: boolean;
}

function lockedPackages(lock: Obj): Map<string, Locked> {
  const out = new Map<string, Locked>();
  for (const [path, value] of Object.entries(lock['packages'] as Obj)) {
    const at = path.lastIndexOf('node_modules/');
    // la radice, le cartelle dei workspace e i collegamenti sono il progetto stesso
    if (at < 0 || !isObject(value) || value['link'] === true) continue;
    const name = typeof value['name'] === 'string' ? value['name'] : path.slice(at + 'node_modules/'.length);
    const version = typeof value['version'] === 'string' ? value['version'] : String(value['resolved'] ?? '?');
    const entry = out.get(name) ?? { versions: new Map<string, string>(), dev: true };
    const integrity = typeof value['integrity'] === 'string' ? value['integrity'] : '';
    entry.versions.set(version, entry.versions.get(version) || integrity);
    entry.dev &&= value['dev'] === true;
    out.set(name, entry);
  }
  return out;
}

const sortVersions = (versions: Iterable<string>): string[] =>
  [...versions].sort((x, y) => {
    const a = parseVersion(x);
    const b = parseVersion(y);
    return a && b ? compareVersions(a, b) : x < y ? -1 : x > y ? 1 : 0;
  });

function rootOf(lock: Obj): Obj {
  const root = (lock['packages'] as Obj)[''];
  return isObject(root) ? root : {};
}

function diffLock(a: Obj, b: Obj): Diff {
  const before = lockedPackages(a);
  const after = lockedPackages(b);
  const direct = new Set([rootOf(a), rootOf(b)].flatMap((r) => SECTIONS.flatMap((s) => [...strings(r[s]).keys()])));
  const out: Dependency[] = [];
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const x = before.get(name);
    const y = after.get(name);
    const base = { name, direct: direct.has(name), section: (y ?? x)!.dev ? 'dev' : '', fromSection: '' };
    const from = sortVersions(x?.versions.keys() ?? []);
    const to = sortVersions(y?.versions.keys() ?? []);
    const list = (v: string[]): string => v.join(', ');
    if (!x) out.push({ ...base, change: 'added', from: '', to: list(to), ...NO_BUMP });
    else if (!y) out.push({ ...base, change: 'removed', from: list(from), to: '', ...NO_BUMP });
    else {
      const gone = from.filter((v) => !y.versions.has(v));
      const fresh = to.filter((v) => !x.versions.has(v));
      if (gone.length && fresh.length) {
        // si confrontano la più alta uscita e la più alta entrata
        const g = parseVersion(gone[gone.length - 1]);
        const f = parseVersion(fresh[fresh.length - 1]);
        out.push({ ...base, change: 'updated', from: list(gone), to: list(fresh), ...(g && f ? bumpOf(g, f) : NO_BUMP) });
      } else if (gone.length || fresh.length) {
        out.push({ ...base, change: 'copies', from: list(from), to: list(to), ...NO_BUMP });
      }
      const altered = from.filter((v) => y.versions.has(v) && x.versions.get(v) && y.versions.get(v) && x.versions.get(v) !== y.versions.get(v));
      if (altered.length) out.push({ ...base, change: 'content', from: list(altered), to: list(altered), ...NO_BUMP });
    }
  }
  return {
    kind: 'lock',
    dependencies: out,
    fields: [
      ...fieldChanges('engines', strings(rootOf(a)['engines']), strings(rootOf(b)['engines'])),
      ...fieldChanges('other', strings({ version: a['version'] }), strings({ version: b['version'] })),
    ],
  };
}

const rank = (d: Dependency): number => (d.breaking ? 0 : d.change === 'content' ? 1 : d.change === 'updated' ? 2 : d.change === 'added' ? 3 : d.change === 'removed' ? 4 : 5);

/** Le due letture devono essere dello stesso tipo. Prima le modifiche che possono rompere, poi per nome. */
export function diff(a: Obj, b: Obj, kind: 'package' | 'lock'): Diff {
  const out = kind === 'lock' ? diffLock(a, b) : diffPackage(a, b);
  out.dependencies.sort((x, y) => rank(x) - rank(y) || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  return out;
}

export interface Summary {
  added: number;
  removed: number;
  updated: number;
  breaking: number;
  other: number;
}

export function summarize(d: Diff): Summary {
  const s: Summary = { added: 0, removed: 0, updated: 0, breaking: 0, other: 0 };
  for (const x of d.dependencies) {
    if (x.change === 'added' || x.change === 'removed' || x.change === 'updated') s[x.change]++;
    else s.other++;
    if (x.breaking) s.breaking++;
  }
  return s;
}

// --- Markdown -------------------------------------------------------------------------------------------------

/** Codice in linea dentro una tabella: regge backtick, barre verticali e a capo; evita anche le menzioni «@nome». */
export function mdCode(text: string): string {
  const flat = text.replace(/\r?\n|\r/g, ' ').replace(/\|/g, '\\|');
  if (flat === '') return '';
  const longest = Math.max(0, ...(flat.match(/`+/g) ?? []).map((t) => t.length));
  const fence = '`'.repeat(longest + 1);
  const pad = flat.startsWith('`') || flat.endsWith('`') ? ' ' : '';
  return fence + pad + flat + pad + fence;
}

export interface Labels {
  title: string;
  breakingTitle: string;
  depsTitle: string;
  fieldsTitle: string;
  none: string;
  columns: [string, string, string, string, string];
  change: (d: Dependency) => string;
  section: (d: Dependency) => string;
  group: Record<FieldChange['group'], string>;
}

export function toMarkdown(d: Diff, labels: Labels): string {
  const out = [`## ${labels.title}`, ''];
  if (!d.dependencies.length && !d.fields.length) return out.concat(labels.none, '').join('\n');
  const table = (rows: string[][], head: string[]): string[] => [
    `| ${head.join(' | ')} |`,
    `|${head.map(() => ' --- ').join('|')}|`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
    '',
  ];
  const [name, change, from, to, section] = labels.columns;
  const rows = (list: Dependency[]): string[][] => list.map((x) => [mdCode(x.name), labels.change(x), mdCode(x.from), mdCode(x.to), labels.section(x)]);
  const breaking = d.dependencies.filter((x) => x.breaking);
  const rest = d.dependencies.filter((x) => !x.breaking);
  if (breaking.length) out.push(`### ${labels.breakingTitle}`, '', ...table(rows(breaking), [name, change, from, to, section]));
  if (rest.length) out.push(`### ${labels.depsTitle}`, '', ...table(rows(rest), [name, change, from, to, section]));
  if (d.fields.length) {
    out.push(`### ${labels.fieldsTitle}`, '', ...table(d.fields.map((f) => [`${labels.group[f.group]} ${mdCode(f.name)}`, mdCode(f.from ?? ''), mdCode(f.to ?? '')]), [name, from, to]));
  }
  return out.join('\n');
}

export const SAMPLE_OLD = `{
  "name": "demo-app",
  "version": "1.4.0",
  "scripts": { "build": "tsc", "test": "jest" },
  "engines": { "node": ">=18" },
  "dependencies": { "express": "^4.18.2", "lodash": "4.17.20", "zod": "^3.22.4", "moment": "^2.29.4" },
  "devDependencies": { "typescript": "~5.2.2", "jest": "^29.7.0", "esbuild": "^0.19.12" }
}
`;

export const SAMPLE_NEW = `{
  "name": "demo-app",
  "version": "1.5.0",
  "scripts": { "build": "tsc -p tsconfig.build.json", "test": "vitest run" },
  "engines": { "node": ">=20" },
  "dependencies": { "express": "^5.0.1", "lodash": "4.17.21", "zod": "^3.23.8", "date-fns": "^3.6.0" },
  "devDependencies": { "typescript": "~5.6.3", "vitest": "^2.1.8", "esbuild": "^0.24.0" }
}
`;
