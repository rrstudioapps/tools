// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Tester di pattern glob (stile minimatch/gitignore) e di intervalli semver (stile npm / node-semver).
 * Implementazione propria, senza dipendenze e senza espressioni regolari costruite dall'utente: il glob si confronta
 * segmento per segmento con tempi polinomiali, quindi nessun pattern può bloccare il browser.
 */

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export const MAX_LINES = 5000;
export const MAX_LINE_LENGTH = 1000;
export const MAX_PATTERN_LENGTH = 300;
export const MAX_RANGE_LENGTH = 500;
const MAX_BRACE_ALTERNATIVES = 1000;

// ───────────────────────────── Glob ─────────────────────────────

export interface GlobOptions {
  /** `*`, `?` e `[…]` possono corrispondere a nomi che iniziano con il punto. */
  dot: boolean;
  ignoreCase: boolean;
  /** Regole gitignore: senza `/` vale a qualsiasi profondità, `/` iniziale ancora, `/` finale = solo cartelle, una cartella copre il suo contenuto. */
  gitignore: boolean;
}

type Tok =
  | { t: 'lit'; c: string }
  | { t: 'any' }
  | { t: 'star' }
  | { t: 'class'; neg: boolean; ranges: [string, string][] };
type Seg = { globstar: true } | { globstar: false; toks: Tok[] };

export interface GlobMatcher {
  /** Vero se il percorso corrisponde al pattern (già tenendo conto della negazione `!`). */
  test(path: string): boolean;
  negated: boolean;
}

/** Espansione delle graffe `{a,b}` e `{1..3}`; le graffe senza virgola né intervallo restano letterali. */
export function expandBraces(pattern: string): Result<string[]> {
  let count = 0;
  const walk = (p: string): string[] => {
    for (let i = 0; i < p.length; i++) {
      if (p[i] === '\\') {
        i++;
        continue;
      }
      if (p[i] !== '{') continue;
      let depth = 0;
      let end = -1;
      const commas: number[] = [];
      for (let j = i; j < p.length; j++) {
        if (p[j] === '\\') {
          j++;
          continue;
        }
        if (p[j] === '{') depth++;
        else if (p[j] === '}') {
          depth--;
          if (depth === 0) {
            end = j;
            break;
          }
        } else if (p[j] === ',' && depth === 1) commas.push(j);
      }
      if (end < 0) continue;
      const body = p.slice(i + 1, end);
      let alts: string[] | null = null;
      const range = /^(-?\d+)\.\.(-?\d+)$/.exec(body);
      const letters = /^([a-zA-Z])\.\.([a-zA-Z])$/.exec(body);
      if (letters) {
        const a = letters[1].charCodeAt(0);
        const b = letters[2].charCodeAt(0);
        const step = a <= b ? 1 : -1;
        alts = [];
        for (let n = a; step > 0 ? n <= b : n >= b; n += step) alts.push(String.fromCharCode(n));
      } else if (range) {
        const a = Number(range[1]);
        const b = Number(range[2]);
        if (Math.abs(b - a) >= MAX_BRACE_ALTERNATIVES) throw new Error('braces');
        alts = [];
        const step = a <= b ? 1 : -1;
        // `{01..10}`: se un estremo ha uno zero davanti, tutti i numeri hanno la stessa larghezza
        const width = [range[1], range[2]].some((x) => /^-?0\d/.test(x)) ? Math.max(range[1].length, range[2].length) : 0;
        for (let n = a; step > 0 ? n <= b : n >= b; n += step) {
          alts.push((n < 0 ? '-' : '') + String(Math.abs(n)).padStart(width - (n < 0 ? 1 : 0), '0'));
        }
      } else if (commas.length > 0) {
        alts = [];
        let from = i + 1;
        for (const c of [...commas, end]) {
          alts.push(p.slice(from, c));
          from = c + 1;
        }
      }
      if (!alts) continue;
      const pre = p.slice(0, i);
      const post = p.slice(end + 1);
      const out: string[] = [];
      for (const alt of alts) {
        for (const r of walk(pre + alt + post)) out.push(r);
      }
      return out;
    }
    // si contano le alternative finali, non i passaggi intermedi
    if (++count > MAX_BRACE_ALTERNATIVES) throw new Error('braces');
    return [p];
  };
  try {
    return { ok: true, value: walk(pattern) };
  } catch {
    return { ok: false, error: 'braces' };
  }
}

/** Classi POSIX dentro le parentesi quadre (solo ASCII). */
const POSIX: Record<string, [string, string][]> = {
  alnum: [['0', '9'], ['A', 'Z'], ['a', 'z']],
  alpha: [['A', 'Z'], ['a', 'z']],
  digit: [['0', '9']],
  lower: [['a', 'z']],
  upper: [['A', 'Z']],
  space: [['\t', '\r'], [' ', ' ']],
  punct: [['!', '/'], [':', '@'], ['[', '`'], ['{', '~']],
  word: [['0', '9'], ['A', 'Z'], ['_', '_'], ['a', 'z']],
  xdigit: [['0', '9'], ['A', 'F'], ['a', 'f']],
};

function parseSegment(segment: string): Result<Seg> {
  if (/^\*{2,}$/.test(segment)) return { ok: true, value: { globstar: true } };
  // per code point, così `?` vale un carattere anche fuori dal BMP
  const s = Array.from(segment);
  const toks: Tok[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) {
      toks.push({ t: 'lit', c: s[++i] });
    } else if (c === '*') {
      while (s[i + 1] === '*') i++;
      toks.push({ t: 'star' });
    } else if (c === '?') {
      toks.push({ t: 'any' });
    } else if (c === '[') {
      let j = i + 1;
      const neg = s[j] === '!' || s[j] === '^';
      if (neg) j++;
      const first = j;
      const items: ({ c: string; esc: boolean } | { set: [string, string][] })[] = [];
      while (j < s.length && (s[j] !== ']' || j === first)) {
        if (s[j] === '[' && s[j + 1] === ':') {
          const end = s.indexOf(':', j + 2);
          const set = end > 0 && s[end + 1] === ']' ? POSIX[s.slice(j + 2, end).join('')] : undefined;
          if (set) {
            items.push({ set });
            j = end + 2;
            continue;
          }
        }
        const esc = s[j] === '\\' && j + 1 < s.length;
        if (esc) j++;
        items.push({ c: s[j++], esc });
      }
      if (j >= s.length) {
        toks.push({ t: 'lit', c: '[' });
        continue;
      }
      const ranges: [string, string][] = [];
      for (let m = 0; m < items.length; m++) {
        const lo = items[m];
        if ('set' in lo) {
          ranges.push(...lo.set);
          continue;
        }
        const dash = items[m + 1];
        const hi = items[m + 2];
        if (dash && 'c' in dash && dash.c === '-' && !dash.esc && hi && 'c' in hi) {
          if (lo.c > hi.c) return { ok: false, error: 'range' };
          ranges.push([lo.c, hi.c]);
          m += 2;
        } else ranges.push([lo.c, lo.c]);
      }
      toks.push({ t: 'class', neg, ranges });
      i = j;
    } else toks.push({ t: 'lit', c });
  }
  return { ok: true, value: { globstar: false, toks } };
}

function tokMatches(tok: Tok, ch: string): boolean {
  switch (tok.t) {
    case 'lit':
      return tok.c === ch;
    case 'any':
      return true;
    case 'class':
      return tok.ranges.some(([lo, hi]) => ch >= lo && ch <= hi) !== tok.neg;
    case 'star':
      return true;
  }
}

/** Confronto di un segmento: `*` con un solo punto di ripartenza (tempo O(n·m)). */
function matchSegment(toks: readonly Tok[], name: string, dot: boolean): boolean {
  const str = Array.from(name);
  if (!dot && str[0] === '.' && !(toks[0]?.t === 'lit' && toks[0].c === '.')) return false;
  let ti = 0;
  let si = 0;
  let starTi = -1;
  let starSi = 0;
  while (si < str.length) {
    const tok = toks[ti];
    if (tok && tok.t === 'star') {
      starTi = ti++;
      starSi = si;
    } else if (tok && tokMatches(tok, str[si])) {
      ti++;
      si++;
    } else if (starTi >= 0) {
      ti = starTi + 1;
      si = ++starSi;
    } else return false;
  }
  while (toks[ti]?.t === 'star') ti++;
  return ti === toks.length;
}

/** Confronto di tutti i segmenti, con `**` che copre zero o più cartelle (se è l'ultimo, almeno un nome). */
function matchSegments(pat: readonly Seg[], path: readonly string[], dot: boolean): boolean {
  const P = pat.length;
  const S = path.length;
  // ok[i][j]: pat[i..] corrisponde a path[j..]
  const ok: boolean[][] = Array.from({ length: P + 1 }, () => new Array<boolean>(S + 1).fill(false));
  ok[P][S] = true;
  for (let i = P - 1; i >= 0; i--) {
    const seg = pat[i];
    for (let j = S; j >= 0; j--) {
      if (seg.globstar) {
        const last = i === P - 1;
        let v = !last && ok[i + 1][j];
        if (!v && j < S && (dot || !path[j].startsWith('.'))) v = ok[i][j + 1] || (last && ok[i + 1][j + 1]);
        ok[i][j] = v;
      } else ok[i][j] = j < S && ok[i + 1][j + 1] && matchSegment(seg.toks, path[j], dot);
    }
  }
  return ok[0][0];
}

export function splitPath(raw: string): { segments: string[]; isDir: boolean } {
  const p = raw.replace(/\\/g, '/');
  return { segments: p.split('/').filter((s) => s !== '' && s !== '.'), isDir: p.endsWith('/') };
}

export function compileGlob(input: string, options: GlobOptions): Result<GlobMatcher> {
  if (input.length > MAX_PATTERN_LENGTH) return { ok: false, error: 'long' };
  const negated = input.startsWith('!');
  let pattern = negated ? input.slice(1) : input;
  if (pattern.trim() === '') return { ok: false, error: 'empty' };
  if (options.ignoreCase) pattern = pattern.toLowerCase();
  // git non espande le graffe
  const expanded: Result<string[]> = options.gitignore ? { ok: true, value: [pattern] } : expandBraces(pattern);
  if (!expanded.ok) return expanded;
  const dot = options.dot || options.gitignore;
  const alts: { segs: Seg[]; dirOnly: boolean }[] = [];
  for (let alt of expanded.value) {
    let dirOnly = false;
    if (options.gitignore) {
      const anchored = alt.startsWith('/');
      alt = alt.replace(/^\/+/, '');
      if (/(^|[^\\])\/+$/.test(alt)) {
        dirOnly = true;
        alt = alt.replace(/\/+$/, '');
      }
      if (alt === '') return { ok: false, error: 'empty' };
      if (!anchored && !alt.includes('/')) alt = '**/' + alt;
    }
    const segs: Seg[] = [];
    for (const raw of alt.split('/')) {
      if (raw === '' || raw === '.') continue;
      const r = parseSegment(raw);
      if (!r.ok) return r;
      segs.push(r.value);
    }
    if (segs.length === 0) return { ok: false, error: 'empty' };
    alts.push({ segs, dirOnly });
  }
  const test = (path: string): boolean => {
    const { segments, isDir } = splitPath(options.ignoreCase ? path.toLowerCase() : path);
    if (segments.length === 0) return false;
    let hit = false;
    for (const a of alts) {
      if (options.gitignore) {
        // una cartella che corrisponde copre tutto ciò che contiene
        for (let k = 1; k <= segments.length && !hit; k++) {
          if (a.dirOnly && k === segments.length && !isDir) continue;
          hit = matchSegments(a.segs, segments.slice(0, k), dot);
        }
      } else hit = matchSegments(a.segs, segments, dot);
      if (hit) break;
    }
    return hit !== negated;
  };
  return { ok: true, value: { test, negated } };
}

/** Righe non vuote (tolti gli spazi attorno), con il limite di quantità e lunghezza; `truncated` se qualcosa è stato scartato. */
export function splitLines(text: string): { lines: string[]; truncated: boolean } {
  const all = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
  const lines = all.slice(0, MAX_LINES).map((l) => l.slice(0, MAX_LINE_LENGTH));
  return { lines, truncated: all.length > MAX_LINES || all.some((l) => l.length > MAX_LINE_LENGTH) };
}

export interface GlobRow {
  path: string;
  match: boolean;
}

export function testGlob(pattern: string, pathsText: string, options: GlobOptions): Result<{ rows: GlobRow[]; truncated: boolean }> {
  const m = compileGlob(pattern, options);
  if (!m.ok) return m;
  const { lines, truncated } = splitLines(pathsText);
  return { ok: true, value: { rows: lines.map((path) => ({ path, match: m.value.test(path) })), truncated } };
}

// ───────────────────────────── Semver ─────────────────────────────

export interface Version {
  major: number;
  minor: number;
  patch: number;
  pre: (string | number)[];
}

const NUM = /^(?:0|[1-9]\d*)$/;

function parsePre(text: string): (string | number)[] | null {
  const ids = text.split('.');
  const out: (string | number)[] = [];
  for (const id of ids) {
    if (!/^[0-9A-Za-z-]+$/.test(id)) return null;
    if (/^\d+$/.test(id)) {
      if (!NUM.test(id)) return null;
      out.push(Number(id));
    } else out.push(id);
  }
  return out;
}

/** Versione completa `1.2.3`, `v1.2.3`, `1.2.3-beta.1`, `1.2.3+build`; `null` se non valida. */
export function parseVersion(text: string): Version | null {
  const m = /^[=v\s]*(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*$/.exec(text.trim());
  if (!m || !NUM.test(m[1]) || !NUM.test(m[2]) || !NUM.test(m[3])) return null;
  const v: Version = { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: [] };
  if (![v.major, v.minor, v.patch].every(Number.isSafeInteger)) return null;
  if (m[4] !== undefined) {
    const pre = parsePre(m[4]);
    if (!pre) return null;
    v.pre = pre;
  }
  return v;
}

export function formatVersion(v: Version): string {
  return `${v.major}.${v.minor}.${v.patch}${v.pre.length ? '-' + v.pre.join('.') : ''}`;
}

/** Precedenza semver: -1, 0 o 1 (i metadati di build non contano). */
export function compareVersions(a: Version, b: Version): number {
  for (const k of ['major', 'minor', 'patch'] as const) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  if (a.pre.length === 0 || b.pre.length === 0) return a.pre.length === b.pre.length ? 0 : a.pre.length === 0 ? 1 : -1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i];
    const y = b.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1;
    if (typeof x === 'number') return -1;
    if (typeof y === 'number') return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

export type Op = '<' | '<=' | '>' | '>=' | '=';
export interface Comparator {
  op: Op;
  v: Version;
}
/** Un insieme di comparatori in AND; vuoto = qualsiasi versione (`*`). */
export type ComparatorSet = Comparator[];

export function formatComparator(c: Comparator): string {
  return (c.op === '=' ? '' : c.op) + formatVersion(c.v);
}

export function formatRange(sets: readonly ComparatorSet[]): string {
  return sets.map((s) => (s.length === 0 ? '*' : s.map(formatComparator).join(' '))).join(' || ');
}

interface Partial {
  /** `null` = jolly (x, X, *, oppure assente). */
  M: number | null;
  m: number | null;
  p: number | null;
  pre: (string | number)[];
}

function parsePartial(text: string): Partial | null {
  const m = /^[v=]*(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text);
  if (!m) return null;
  const num = (s: string | undefined): number | null | undefined => (s === undefined || /^[xX*]$/.test(s) ? null : NUM.test(s) ? Number(s) : undefined);
  const M = num(m[1]);
  const mi = num(m[2]);
  const p = num(m[3]);
  if (M === undefined || mi === undefined || p === undefined) return null;
  if (![M, mi, p].every((n) => n === null || Number.isSafeInteger(n))) return null;
  // come node-semver: prerelease e build solo dopo major.minor.patch
  if (m[3] === undefined && /[-+]/.test(text)) return null;
  let pre: (string | number)[] = [];
  if (m[4] !== undefined) {
    const parsed = parsePre(m[4]);
    if (!parsed) return null;
    pre = parsed;
  }
  // un jolly rende jolly tutto ciò che segue (1.x.3 → 1.x.x)
  const minor = M === null ? null : mi;
  const patch = minor === null ? null : p;
  return { M, m: minor, p: patch, pre: patch === null ? [] : pre };
}

const ver = (major: number, minor: number, patch: number, pre: (string | number)[] = []): Version => ({ major, minor, patch, pre });
const lt0 = (major: number, minor: number, patch: number): Comparator => ({ op: '<', v: ver(major, minor, patch, [0]) });
const ge = (major: number, minor: number, patch: number, pre: (string | number)[] = []): Comparator => ({ op: '>=', v: ver(major, minor, patch, pre) });

/** Estremo inferiore di una versione parziale: con le prerelease incluse node-semver parte da `-0`. */
const floor = (incl: boolean): number[] => (incl ? [0] : []);

function caret(q: Partial, incl: boolean): ComparatorSet {
  const { M, m, p, pre } = q;
  if (M === null) return [];
  if (m === null) return [ge(M, 0, 0, floor(incl)), lt0(M + 1, 0, 0)];
  if (p === null) return [ge(M, m, 0, floor(incl)), M === 0 ? lt0(M, m + 1, 0) : lt0(M + 1, 0, 0)];
  if (M === 0) return m === 0 ? [ge(M, m, p, pre), lt0(M, m, p + 1)] : [ge(M, m, p, pre), lt0(M, m + 1, 0)];
  return [ge(M, m, p, pre), lt0(M + 1, 0, 0)];
}

function tilde(q: Partial): ComparatorSet {
  const { M, m, p, pre } = q;
  if (M === null) return [];
  if (m === null) return [ge(M, 0, 0), lt0(M + 1, 0, 0)];
  if (p === null) return [ge(M, m, 0), lt0(M, m + 1, 0)];
  return [ge(M, m, p, pre), lt0(M, m + 1, 0)];
}

function xrange(op: Op, q: Partial, incl: boolean): ComparatorSet {
  const { M, m, p, pre } = q;
  if (M === null) return op === '>' || op === '<' ? [lt0(0, 0, 0)] : [];
  if (op === '=') {
    if (m === null) return [ge(M, 0, 0, floor(incl)), lt0(M + 1, 0, 0)];
    if (p === null) return [ge(M, m, 0, floor(incl)), lt0(M, m + 1, 0)];
    return [{ op, v: ver(M, m, p, pre) }];
  }
  if (m !== null && p !== null) return [{ op, v: ver(M, m, p, pre) }];
  // parziale (1 o 1.2) con un operatore di confronto
  switch (op) {
    case '>':
      return m === null ? [ge(M + 1, 0, 0, floor(incl))] : [ge(M, m + 1, 0, floor(incl))];
    case '>=':
      return [ge(M, m ?? 0, 0, floor(incl))];
    case '<':
      return [lt0(M, m ?? 0, 0)];
    default: // '<='
      return m === null ? [lt0(M + 1, 0, 0)] : [lt0(M, m + 1, 0)];
  }
}

function parseToken(token: string, incl: boolean): ComparatorSet | null {
  const m = /^(\^|~>?|>=|<=|>|<|=)?(.*)$/.exec(token);
  if (!m) return null;
  const q = parsePartial(m[2]);
  if (!q) return null;
  const op = m[1] ?? '';
  if (op === '^') return caret(q, incl);
  if (op === '~' || op === '~>') return tilde(q);
  return xrange((op || '=') as Op, q, incl);
}

function hyphen(from: string, to: string, incl: boolean): string | null {
  const a = parsePartial(from);
  const b = parsePartial(to);
  if (!a || !b) return null;
  const lo = a.M === null ? '' : `>=${a.M}.${a.m ?? 0}.${a.p ?? 0}${a.pre.length ? '-' + a.pre.join('.') : incl ? '-0' : ''}`;
  let hi: string;
  if (b.M === null) hi = '';
  else if (b.m === null) hi = `<${b.M + 1}.0.0-0`;
  else if (b.p === null) hi = `<${b.M}.${b.m + 1}.0-0`;
  else hi = `<=${b.M}.${b.m}.${b.p}${b.pre.length ? '-' + b.pre.join('.') : ''}`;
  return [lo, hi].filter((x) => x !== '').join(' ') || '*';
}

/** Intervallo npm → insiemi di comparatori in OR; errore `range` se non valido. */
export function parseRange(text: string, includePrerelease = false): Result<ComparatorSet[]> {
  if (text.length > MAX_RANGE_LENGTH) return { ok: false, error: 'long' };
  const sets: ComparatorSet[] = [];
  for (const part of text.split('||')) {
    let s = part.trim();
    let bad = false;
    s = s.replace(/(\S+)\s+-\s+(\S+)/g, (_all, a: string, b: string) => {
      const h = hyphen(a, b, includePrerelease);
      if (h === null) bad = true;
      return h ?? '';
    });
    if (bad) return { ok: false, error: 'range' };
    s = s.replace(/(<=|>=|<|>|=|~>|~|\^)\s+/g, '$1');
    const set: ComparatorSet = [];
    for (const tok of s.split(/\s+/).filter((t) => t !== '')) {
      const cs = parseToken(tok, includePrerelease);
      if (!cs) return { ok: false, error: 'range' };
      set.push(...cs);
    }
    sets.push(set);
  }
  return { ok: true, value: sets };
}

function passes(c: Comparator, v: Version): boolean {
  const r = compareVersions(v, c.v);
  switch (c.op) {
    case '<':
      return r < 0;
    case '<=':
      return r <= 0;
    case '>':
      return r > 0;
    case '>=':
      return r >= 0;
    case '=':
      return r === 0;
  }
}

export type Failure = { kind: 'cmp'; comparator: string } | { kind: 'pre' };

/** `null` se la versione soddisfa l'insieme, altrimenti il primo motivo. */
export function failure(set: ComparatorSet, v: Version, includePrerelease: boolean): Failure | null {
  for (const c of set) if (!passes(c, v)) return { kind: 'cmp', comparator: formatComparator(c) };
  if (v.pre.length > 0 && !includePrerelease) {
    const allowed = set.some((c) => c.v.pre.length > 0 && c.v.major === v.major && c.v.minor === v.minor && c.v.patch === v.patch);
    if (!allowed) return { kind: 'pre' };
  }
  return null;
}

export interface VersionRow {
  text: string;
  /** `null` se la riga non è una versione valida. */
  version: Version | null;
  match: boolean;
  /** Un motivo per ogni insieme dell'intervallo (vuoto se soddisfa o non è valida). */
  reasons: Failure[];
}

export interface SemverResult {
  normalized: string;
  rows: VersionRow[];
  max: Version | null;
  min: Version | null;
  truncated: boolean;
}

export function testSemver(rangeText: string, versionsText: string, includePrerelease: boolean): Result<SemverResult> {
  const r = parseRange(rangeText, includePrerelease);
  if (!r.ok) return r;
  const { lines, truncated } = splitLines(versionsText);
  const rows: VersionRow[] = lines.map((text) => {
    const version = parseVersion(text);
    if (!version) return { text, version: null, match: false, reasons: [] };
    const fails = r.value.map((s) => failure(s, version, includePrerelease));
    const match = fails.some((f) => f === null);
    return { text, version, match, reasons: match ? [] : (fails as Failure[]) };
  });
  let max: Version | null = null;
  let min: Version | null = null;
  for (const row of rows) {
    if (!row.match || !row.version) continue;
    if (!max || compareVersions(row.version, max) > 0) max = row.version;
    if (!min || compareVersions(row.version, min) < 0) min = row.version;
  }
  return { ok: true, value: { normalized: formatRange(r.value), rows, max, min, truncated } };
}
