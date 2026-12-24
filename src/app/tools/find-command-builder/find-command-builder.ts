// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { dashSafe, lines, shellPath, shellQuote, type Part } from '../rsync-command-builder/shell-quote';

export const SYSTEMS = ['gnu', 'bsd'] as const;
export const NAME_MODES = ['name', 'path'] as const;
export const TYPES = ['any', 'f', 'd', 'l'] as const;
export const COMPARES = ['more', 'less', 'exact'] as const;
export const SIZE_UNITS = ['c', 'k', 'M', 'G'] as const;
export const TIME_FIELDS = ['m', 'a', 'c'] as const;
export const AGES = ['older', 'newer', 'exact'] as const;
export const TIME_UNITS = ['day', 'min'] as const;
export const PERM_MODES = ['exact', 'all', 'any'] as const;
export const ACTIONS = ['print', 'print0', 'ls', 'exec', 'delete'] as const;
export const EXEC_MODES = ['plus', 'semi'] as const;

export interface FindInput {
  system: (typeof SYSTEMS)[number];
  start: string;
  names: string;
  nameMode: (typeof NAME_MODES)[number];
  ignoreCase: boolean;
  type: (typeof TYPES)[number];
  sizeCmp: (typeof COMPARES)[number];
  size: string;
  sizeUnit: (typeof SIZE_UNITS)[number];
  exactBytes: boolean;
  timeField: (typeof TIME_FIELDS)[number];
  age: (typeof AGES)[number];
  time: string;
  timeUnit: (typeof TIME_UNITS)[number];
  perm: string;
  permMode: (typeof PERM_MODES)[number];
  user: string;
  group: string;
  empty: boolean;
  minDepth: string;
  maxDepth: string;
  excludes: string;
  action: (typeof ACTIONS)[number];
  command: string;
  execMode: (typeof EXEC_MODES)[number];
}

export const DEFAULT_INPUT: FindInput = {
  system: 'gnu', start: '.', names: '', nameMode: 'name', ignoreCase: false, type: 'any', sizeCmp: 'more', size: '', sizeUnit: 'M', exactBytes: false,
  timeField: 'm', age: 'older', time: '', timeUnit: 'day', perm: '', permMode: 'exact', user: '', group: '', empty: false,
  minDepth: '', maxDepth: '', excludes: '', action: 'print', command: '', execMode: 'plus',
};

export const MAX_PATTERNS = 50;
export const MAX_VALUE = 1000;

export type FindError =
  | 'start' | 'size' | 'sizeZero' | 'time' | 'timeZero' | 'perm' | 'user' | 'group' | 'minDepth' | 'maxDepth' | 'depthOrder'
  | 'nameSlash' | 'command' | 'commandQuote' | 'commandShell' | 'commandBraces' | 'patterns' | 'long' | 'nul';
export type FindWarning = 'delete' | 'deleteAll' | 'rootStart' | 'exec' | 'sizeRound' | 'sizeDir' | 'pruneStart' | 'emptyDelete' | 'anyGnu' | 'bsdTime';

export interface FindResult {
  ok: true;
  /** Lo stesso filtro con -print al posto di -exec o -delete, da lanciare prima. */
  preview: string | null;
  command: string;
  parts: Part[];
  warnings: FindWarning[];
}
export type FindBuild = FindResult | { ok: false; errors: FindError[] };

const OWNER = /^[A-Za-z0-9_][A-Za-z0-9_.@-]*\$?$/;
const BYTES: Record<FindInput['sizeUnit'], number> = { c: 1, k: 1024, M: 1024 ** 2, G: 1024 ** 3 };

/** Spezza «comando argomenti» come farebbe la shell, senza espandere nulla; null se mancano apici. */
export function splitWords(text: string): { value: string; quoted: boolean }[] | null {
  const words: { value: string; quoted: boolean }[] = [];
  const token = /\s*(?:((?:'[^']*'|"(?:\\.|[^"\\])*"|\\.|[^\s'"\\])+)|(\S))/gy;
  const trimmed = text.trimEnd();
  while (token.lastIndex < trimmed.length) {
    const match = token.exec(trimmed);
    if (!match || match[1] === undefined) return null;
    const value = match[1].replace(/'([^']*)'|"((?:\\.|[^"\\])*)"|\\(.)/g, (_all, single?: string, double?: string, escaped?: string) =>
      single ?? double?.replace(/\\(["\\$`])/g, '$1') ?? escaped ?? '');
    words.push({ value, quoted: /['"\\]/.test(match[1]) });
  }
  return words;
}

/** Nei modelli di -path i caratteri jolly del percorso di partenza vanno presi alla lettera. */
function escapeGlob(text: string): string {
  return text.replace(/[\\*?[\]]/g, '\\$&');
}

function globMatch(pattern: string, name: string): boolean {
  const source = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${source}$`).test(name);
}

function count(value: string, max: number): number | null {
  return /^\d+$/.test(value) && Number(value) <= max ? Number(value) : null;
}

export function buildFind(input: FindInput): FindBuild {
  const errors: FindError[] = [];
  const names = lines(input.names);
  const excludes = lines(input.excludes).map((e) => e.replace(/(?<=.)\/+$/, ''));
  const [sizeText, timeText, perm, user, group, minText, maxText] = [input.size, input.time, input.perm, input.user, input.group, input.minDepth, input.maxDepth].map((v) => v.trim());

  if (!input.start) errors.push('start');
  if (names.length > MAX_PATTERNS || excludes.length > MAX_PATTERNS) errors.push('patterns');
  if ([input.start, input.command, ...names, ...excludes].some((v) => v.length > MAX_VALUE)) errors.push('long');
  if ([input.start, input.command, ...names, ...excludes].some((v) => v.includes('\0'))) errors.push('nul');
  if (input.nameMode === 'name' && names.some((n) => n.includes('/'))) errors.push('nameSlash');
  const size = sizeText ? count(sizeText, 1_000_000) : null;
  if (sizeText && size === null) errors.push('size');
  if (size === 0 && input.sizeCmp === 'less') errors.push('sizeZero');
  const time = timeText ? count(timeText, 10_000_000) : null;
  if (timeText && time === null) errors.push('time');
  if (time === 0 && input.age === 'newer') errors.push('timeZero');
  if (perm && !/^[0-7]{3,4}$/.test(perm)) errors.push('perm');
  if (user && !OWNER.test(user)) errors.push('user');
  if (group && !OWNER.test(group)) errors.push('group');
  const minDepth = minText ? count(minText, 100) : null;
  const maxDepth = maxText ? count(maxText, 100) : null;
  if (minText && minDepth === null) errors.push('minDepth');
  if (maxText && maxDepth === null) errors.push('maxDepth');
  if (minDepth !== null && maxDepth !== null && minDepth > maxDepth) errors.push('depthOrder');

  let words: string[] = [];
  if (input.action === 'exec') {
    const split = splitWords(input.command);
    if (!split) errors.push('commandQuote');
    else if (!split.length) errors.push('command');
    else {
      if (split.some((w) => !w.quoted && /^(\||\|\||&|&&|;|[0-9]?>>?.*|<.*)$/.test(w.value))) errors.push('commandShell');
      if (split.some((w) => w.value.includes('{}'))) errors.push('commandBraces');
      words = split.map((w) => w.value);
    }
  }
  if (errors.length) return { ok: false, errors };

  const parts: Part[] = [];
  const gnu = input.system === 'gnu';
  // «!», «(» e simili all'inizio sarebbero letti come parte dell'espressione
  const start = /^[!(),]/.test(input.start) ? `./${input.start}` : dashSafe(input.start);
  const startArg = shellPath(start);
  parts.push({ token: startArg, key: 'start' });

  const head = ['find', startArg];
  const depth = (option: string, value: number | null, key: string): void => {
    if (value === null) return;
    head.push(option, String(value));
    parts.push({ token: `${option} ${value}`, key, params: { n: value } });
  };
  depth('-mindepth', minDepth, 'mindepth');
  depth('-maxdepth', maxDepth, 'maxdepth');

  const tests: string[] = [];
  const test = (token: string, key: string, params?: Part['params']): void => {
    tests.push(token);
    parts.push({ token, key, params });
  };

  // Esclusioni: -prune non ha effetto con -delete (che visita prima il contenuto) né sopra -mindepth,
  // e in quei casi si scartano i percorsi uno per uno.
  const prune = excludes.length > 0 && input.action !== 'delete' && !(minDepth !== null && minDepth > 1);
  const base = start.replace(/\/+$/, '');
  const fullPath = (pattern: string): string => {
    if (pattern.startsWith('/') || pattern.startsWith('*') || pattern === base || pattern.startsWith(`${base}/`)) return pattern;
    return `${escapeGlob(base)}/${pattern.replace(/^(\.\/)+/, '')}`;
  };
  const quotePattern = (pattern: string): string => (start.startsWith('~') && pattern.startsWith('~') ? shellPath(pattern) : shellQuote(pattern));
  const pruned: string[] = [];
  if (prune) {
    const items = excludes.map((e) => (e.includes('/') ? `-path ${quotePattern(fullPath(e))}` : `-name ${shellQuote(e)}`));
    const group = items.length > 1 ? `\\( ${items.join(' -o ')} \\)` : items[0];
    pruned.push(group, '-prune', '-o');
    parts.push({ token: `${group} -prune -o`, key: 'prune' });
  } else {
    for (const exclude of excludes) {
      if (exclude.includes('/')) {
        const path = fullPath(exclude);
        test(`! -path ${quotePattern(path)} ! -path ${quotePattern(`${path}/*`)}`, 'skip', { p: exclude });
      } else {
        const root = escapeGlob(base);
        test(`! -name ${shellQuote(exclude)} ! -path ${quotePattern(`${root}/${exclude}/*`)} ! -path ${quotePattern(`${root}/*/${exclude}/*`)}`, 'skip', { p: exclude });
      }
    }
  }

  if (input.type !== 'any') test(`-type ${input.type}`, `type.${input.type}`);
  if (names.length) {
    const option = `-${input.ignoreCase ? 'i' : ''}${input.nameMode}`;
    const items = names.map((n) => `${option} ${shellQuote(n)}`);
    const key = input.nameMode === 'name' ? 'name' : 'path';
    test(items.length > 1 ? `\\( ${items.join(' -o ')} \\)` : items[0], input.ignoreCase ? `${key}Case` : key, { p: names.join(', ') });
  }

  const sign = (cmp: 'more' | 'less' | 'exact'): string => ({ more: '+', less: '-', exact: '' })[cmp];
  if (size !== null) {
    const unit = input.exactBytes ? 'c' : input.sizeUnit;
    const value = input.exactBytes ? size * BYTES[input.sizeUnit] : size;
    const token = `-size ${sign(input.sizeCmp)}${value}${unit}`;
    if (unit === 'c') test(token, `size.bytes.${input.sizeCmp}`, { n: value });
    else if (!gnu) test(token, `size.bytes.${input.sizeCmp}`, { n: size * BYTES[unit] });
    else {
      // GNU arrotonda la dimensione per eccesso all'unità intera prima di confrontarla
      const bytes = BYTES[unit];
      if (input.sizeCmp === 'more') test(token, 'size.bytes.more', { n: size * bytes });
      else if (input.sizeCmp === 'less') test(token, 'size.upTo', { n: (size - 1) * bytes });
      else if (size === 0) test(token, 'size.bytes.exact', { n: 0 });
      else test(token, 'size.range', { a: (size - 1) * bytes, b: size * bytes });
    }
  }
  if (time !== null) {
    const unit = input.timeUnit === 'day' ? 'time' : 'min';
    const token = `-${input.timeField}${unit} ${sign(input.age === 'older' ? 'more' : input.age === 'newer' ? 'less' : 'exact')}${time}`;
    const field = `${input.timeField === 'm' ? 'modified' : input.timeField === 'a' ? 'accessed' : 'changed'}`;
    const kind = input.timeUnit === 'min' ? 'min' : gnu ? 'day' : 'bsdDay';
    const n = kind === 'day' && input.age === 'older' ? time + 1 : kind === 'bsdDay' && input.age === 'newer' ? time - 1 : time;
    test(token, `${kind}.${input.age}`, { n, m: kind === 'day' ? time + 1 : time - 1, field });
  }
  if (perm) {
    const prefix = input.permMode === 'all' ? '-' : input.permMode === 'any' ? (gnu ? '/' : '+') : '';
    test(`-perm ${prefix}${perm}`, `perm.${input.permMode}`, { p: perm });
  }
  if (user) test(`-user ${shellQuote(user)}`, 'user', { p: user });
  if (group) test(`-group ${shellQuote(group)}`, 'group', { p: group });
  if (input.empty) test('-empty', 'empty');

  let action = `-${input.action}`;
  if (input.action === 'exec') {
    action = ['-exec', ...words.map(shellQuote), '{}', input.execMode === 'plus' ? '+' : '\\;'].join(' ');
    parts.push({ token: action, key: `exec.${input.execMode}` });
  } else parts.push({ token: action, key: input.action });

  const command = [...head, ...pruned, ...tests, action].join(' ');
  const acts = input.action === 'exec' || input.action === 'delete';
  // -delete implica -depth: la prova deve visitare allo stesso modo
  const preview = acts ? [...head, ...pruned, ...tests, '-print'].join(' ') : null;

  const warnings: FindWarning[] = [];
  const filtered = names.length > 0 || input.type !== 'any' || size !== null || time !== null || Boolean(perm || user || group) || input.empty;
  if (input.action === 'delete') warnings.push(filtered ? 'delete' : 'deleteAll');
  if (input.action === 'exec') warnings.push('exec');
  if (acts && /^(\/+|~\/?)$/.test(input.start)) warnings.push('rootStart');
  if (input.action === 'delete' && input.empty && input.type !== 'f') warnings.push('emptyDelete');
  if (gnu && size === 1 && input.sizeCmp === 'less' && !input.exactBytes && input.sizeUnit !== 'c') warnings.push('sizeRound');
  if (size !== null && input.type === 'any') warnings.push('sizeDir');
  const startName = base.slice(base.lastIndexOf('/') + 1) || '/';
  if (prune && excludes.some((e) => !e.includes('/') && globMatch(e, startName))) warnings.push('pruneStart');
  if (perm && input.permMode === 'any' && gnu) warnings.push('anyGnu');
  if (!gnu && time !== null && input.timeUnit === 'day') warnings.push('bsdTime');

  return { ok: true, preview, command, parts, warnings };
}
