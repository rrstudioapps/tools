// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Stringhe di prova da un'espressione regolare: analizzatore della sintassi di JavaScript, generatore
// pseudocasuale con seme e variazioni che dovrebbero essere rifiutate. La verifica con RegExp sta a parte.

export const MAX_PATTERN = 500;
export const MAX_LENGTH = 1000;
const MAX_STEPS = 20_000;
const MAX_DEPTH = 100;

export type Range = readonly [number, number];
export type Node =
  | { k: 'seq'; items: Node[] }
  | { k: 'alt'; options: Node[] }
  | { k: 'set'; ranges: Range[] }
  | { k: 'lit'; cp: number }
  | { k: 'group'; index: number | null; body: Node }
  | { k: 'rep'; node: Node; min: number; max: number }
  | { k: 'ref'; index: number }
  | { k: 'anchor' };

export interface Flags {
  i: boolean;
  s: boolean;
  u: boolean;
}

export type UnsupportedReason = 'lookaround' | 'unicodeProperty' | 'modifier' | 'octal' | 'syntax' | 'deep';
export class Unsupported extends Error {
  constructor(readonly reason: UnsupportedReason, readonly detail = '') {
    super(reason);
  }
}
export class TooLong extends Error {}

const DIGIT: Range[] = [[48, 57]];
const WORD: Range[] = [[48, 57], [65, 90], [95, 95], [97, 122]];
const SPACE: Range[] = [[9, 13], [32, 32], [160, 160], [5760, 5760], [8192, 8202], [8232, 8233], [8239, 8239], [8287, 8287], [12288, 12288], [65279, 65279]];
const NEWLINES: Range[] = [[10, 10], [13, 13], [8232, 8233]];
const PRINTABLE: Range[] = [[32, 126]];
const LATIN: Range[] = [[0xa1, 0x24f]];
const VISIBLE: Range[] = [[0xa1, 0xd7ff], [0xe000, 0x10ffff]];
const CONTROL: Record<string, number> = { n: 10, r: 13, t: 9, f: 12, v: 11 };

export function normalize(ranges: readonly Range[]): Range[] {
  const out: [number, number][] = [];
  for (const [a, b] of [...ranges].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export function complement(ranges: readonly Range[], max: number): Range[] {
  const out: Range[] = [];
  let from = 0;
  for (const [a, b] of normalize(ranges)) {
    if (a > from) out.push([from, a - 1]);
    from = b + 1;
  }
  if (from <= max) out.push([from, max]);
  return out;
}

function intersect(a: readonly Range[], b: readonly Range[]): Range[] {
  const out: Range[] = [];
  for (const [a1, a2] of a) {
    for (const [b1, b2] of b) {
      const lo = Math.max(a1, b1);
      const hi = Math.min(a2, b2);
      if (lo <= hi) out.push([lo, hi]);
    }
  }
  return out;
}

export interface Ast {
  root: Node;
  flags: Flags;
}

/** Analizza un'espressione già accettata da `new RegExp`. Lancia `Unsupported` per ciò che non sa generare. */
export function parsePattern(source: string, flags: Flags): Ast {
  const chars = flags.u ? [...source] : source.split('');
  const max = flags.u ? 0x10ffff : 0xffff;
  // i riferimenti possono precedere il gruppo: prima si contano i gruppi e si leggono i nomi
  const names = new Map<string, number>();
  let total = 0;
  for (let i = 0, inClass = false; i < chars.length; i++) {
    const c = chars[i];
    if (c === '\\') i++;
    else if (inClass) inClass = c !== ']';
    else if (c === '[') inClass = true;
    else if (c === '(') {
      if (chars[i + 1] !== '?') total++;
      else {
        const named = /^\?<([^=!>][^>]*)>/.exec(chars.slice(i + 1, i + 70).join(''));
        if (named) names.set(named[1], ++total);
      }
    }
  }
  let pos = 0;
  let group = 0;
  let depth = 0;
  const rest = (n = 70): string => chars.slice(pos, pos + n).join('');
  const lit = (c: string): Node => ({ k: 'lit', cp: c.codePointAt(0) as number });
  const set = (ranges: readonly Range[]): Node => ({ k: 'set', ranges: normalize(ranges) });

  /** Escape che valgono sia dentro sia fuori dalle classi; `pos` è dopo la barra. */
  const escape = (): Node => {
    const c = chars[pos++];
    if (c === undefined) throw new Unsupported('syntax');
    switch (c) {
      case 'd': return set(DIGIT);
      case 'D': return set(complement(DIGIT, max));
      case 'w': return set(WORD);
      case 'W': return set(complement(WORD, max));
      case 's': return set(SPACE);
      case 'S': return set(complement(SPACE, max));
      case 'p':
      case 'P':
        if (flags.u) throw new Unsupported('unicodeProperty', '\\' + c);
        return lit(c);
      case 'c': {
        if (/^[a-z]/i.test(rest(1))) return { k: 'lit', cp: (chars[pos++].codePointAt(0) as number) % 32 };
        pos--;
        return lit('\\');
      }
      case 'x': {
        const m = /^[0-9a-f]{2}/i.exec(rest(2));
        if (!m) return lit('x');
        pos += 2;
        return { k: 'lit', cp: parseInt(m[0], 16) };
      }
      case 'u': {
        const braced = flags.u ? /^\{([0-9a-f]+)\}/i.exec(rest()) : null;
        if (braced) {
          pos += braced[0].length;
          return { k: 'lit', cp: parseInt(braced[1], 16) };
        }
        const m = /^[0-9a-f]{4}/i.exec(rest(4));
        if (!m) return lit('u');
        pos += 4;
        let cp = parseInt(m[0], 16);
        const low = flags.u && cp >= 0xd800 && cp <= 0xdbff ? /^\\u(d[c-f][0-9a-f]{2})/i.exec(rest(6)) : null;
        if (low) {
          pos += 6;
          cp = 0x10000 + (cp - 0xd800) * 0x400 + (parseInt(low[1], 16) - 0xdc00);
        }
        return { k: 'lit', cp };
      }
      case '0':
        if (/^\d/.test(rest(1))) throw new Unsupported('octal', '\\0' + rest(1));
        return { k: 'lit', cp: 0 };
      default:
        if (Object.hasOwn(CONTROL, c)) return { k: 'lit', cp: CONTROL[c] };
        if (/[1-9]/.test(c)) throw new Unsupported('octal', '\\' + c);
        return lit(c);
    }
  };

  const charClass = (): Node => {
    const negated = chars[pos] === '^';
    if (negated) pos++;
    const ranges: Range[] = [];
    const atom = (): Node => {
      const c = chars[pos++];
      if (c !== '\\') return lit(c);
      if (chars[pos] === 'b') {
        pos++;
        return { k: 'lit', cp: 8 };
      }
      return escape();
    };
    const add = (n: Node): void => {
      if (n.k === 'lit') ranges.push([n.cp, n.cp]);
      else if (n.k === 'set') ranges.push(...n.ranges);
    };
    while (pos < chars.length && chars[pos] !== ']') {
      const a = atom();
      if (chars[pos] !== '-' || pos + 1 >= chars.length || chars[pos + 1] === ']') {
        add(a);
        continue;
      }
      pos++;
      const b = atom();
      if (a.k === 'lit' && b.k === 'lit') ranges.push([a.cp, b.cp]);
      else {
        add(a);
        add(lit('-'));
        add(b);
      }
    }
    pos++;
    return set(negated ? complement(ranges, max) : ranges);
  };

  const atom = (): Node => {
    const c = chars[pos++];
    if (c === '.') return set(complement(flags.s ? [] : NEWLINES, max));
    if (c === '^' || c === '$') return { k: 'anchor' };
    if (c === '[') return charClass();
    if (c === '(') {
      let index: number | null = null;
      if (chars[pos] === '?') {
        const head = rest();
        if (/^\?<?[=!]/.test(head)) throw new Unsupported('lookaround', '(' + head.slice(0, head[1] === '<' ? 3 : 2));
        const named = /^\?<[^>]*>/.exec(head);
        if (head.startsWith('?:')) pos += 2;
        else if (named) {
          pos += [...named[0]].length;
          index = ++group;
        } else throw new Unsupported('modifier', '(' + head.slice(0, 3));
      } else index = ++group;
      const body = alternation();
      pos++;
      return { k: 'group', index, body };
    }
    if (c === '\\') {
      const e = chars[pos] ?? '';
      if (e === 'b' || e === 'B') {
        pos++;
        return { k: 'anchor' };
      }
      const num = /^[1-9]\d*/.exec(rest());
      if (num && Number(num[0]) <= total) {
        pos += num[0].length;
        return { k: 'ref', index: Number(num[0]) };
      }
      const named = names.size ? /^k<([^>]*)>/.exec(rest()) : null;
      if (named && names.has(named[1])) {
        pos += [...named[0]].length;
        return { k: 'ref', index: names.get(named[1]) as number };
      }
      return escape();
    }
    return lit(c);
  };

  const term = (): Node => {
    const node = atom();
    let min: number;
    let top: number;
    const c = chars[pos];
    const braces = c === '{' ? /^\{(\d+)(,(\d*))?\}/.exec(rest()) : null;
    if (c === '*') [min, top] = [0, Infinity];
    else if (c === '+') [min, top] = [1, Infinity];
    else if (c === '?') [min, top] = [0, 1];
    else if (braces) {
      min = Number(braces[1]);
      top = braces[2] === undefined ? min : braces[3] === '' ? Infinity : Number(braces[3]);
    } else return node;
    pos += braces ? braces[0].length : 1;
    if (chars[pos] === '?') pos++;
    return { k: 'rep', node, min, max: top };
  };

  const alternation = (): Node => {
    if (++depth > MAX_DEPTH) throw new Unsupported('deep');
    const options: Node[] = [];
    for (;;) {
      const items: Node[] = [];
      while (pos < chars.length && chars[pos] !== '|' && chars[pos] !== ')') items.push(term());
      options.push({ k: 'seq', items });
      if (chars[pos] !== '|') break;
      pos++;
    }
    depth--;
    return options.length === 1 ? options[0] : { k: 'alt', options };
  };

  const root = alternation();
  if (pos < chars.length) throw new Unsupported('syntax');
  return { root, flags };
}

// --- numeri pseudocasuali -------------------------------------------------------------------------------------

export type Random = () => number;

/** Generatore con seme (mulberry32 su un hash FNV-1a del testo): stesso seme, stesse stringhe. */
export function seeded(seed: string): Random {
  let a = 0x811c9dc5;
  for (const c of seed) a = Math.imul(a ^ (c.codePointAt(0) as number), 0x01000193) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const below = (random: Random, n: number): number => Math.floor(random() * n);

// --- generazione ----------------------------------------------------------------------------------------------

type Mode = 'min' | 'max' | 'random';

function pick(ranges: readonly Range[], random: Random): number | null {
  let pool: readonly Range[] = ranges;
  for (const preferred of [PRINTABLE, LATIN, VISIBLE]) {
    const common = intersect(ranges, preferred);
    if (common.length) {
      pool = common;
      break;
    }
  }
  const size = pool.reduce((s, [a, b]) => s + b - a + 1, 0);
  if (size === 0) return null;
  let at = below(random, size);
  for (const [a, b] of pool) {
    if (at <= b - a) return a + at;
    at -= b - a + 1;
  }
  return null;
}

function otherCase(cp: number, random: Random): string {
  const c = String.fromCodePoint(cp);
  const variants = [...new Set([c, c.toLowerCase(), c.toUpperCase()])].filter((v) => v.length === c.length);
  return variants[below(random, variants.length)];
}

function groupsIn(node: Node, out: number[] = []): number[] {
  if (node.k === 'seq') node.items.forEach((n) => groupsIn(n, out));
  else if (node.k === 'alt') node.options.forEach((n) => groupsIn(n, out));
  else if (node.k === 'rep') groupsIn(node.node, out);
  else if (node.k === 'group') {
    if (node.index !== null) out.push(node.index);
    groupsIn(node.body, out);
  }
  return out;
}

/** Una stringa dall'albero; null se si incontra un insieme vuoto (es. `[]`). */
function generateOne(ast: Ast, random: Random, mode: Mode, extra: number): string | null {
  let out = '';
  let steps = 0;
  let dead = false;
  const captures = new Map<number, string>();
  const add = (s: string): void => {
    out += s;
    if (out.length > MAX_LENGTH) throw new TooLong();
  };
  const walk = (node: Node): void => {
    if (++steps > MAX_STEPS) throw new TooLong();
    switch (node.k) {
      case 'seq':
        node.items.forEach(walk);
        break;
      case 'alt':
        walk(node.options[below(random, node.options.length)]);
        break;
      case 'lit':
        add(ast.flags.i ? otherCase(node.cp, random) : String.fromCodePoint(node.cp));
        break;
      case 'set': {
        const cp = pick(node.ranges, random);
        if (cp === null) dead = true;
        else add(ast.flags.i ? otherCase(cp, random) : String.fromCodePoint(cp));
        break;
      }
      case 'group': {
        const start = out.length;
        walk(node.body);
        if (node.index !== null) captures.set(node.index, out.slice(start));
        break;
      }
      case 'rep': {
        // con un massimo vicino si prova il limite vero, altrimenti si resta entro «extra» ripetizioni in più
        const top = mode === 'max' && node.max - node.min <= 200 ? node.max : Math.min(node.max, node.min + extra);
        const n = mode === 'min' ? node.min : mode === 'max' ? top : node.min + below(random, top - node.min + 1);
        const inner = groupsIn(node.node);
        for (let i = 0; i < n; i++) {
          inner.forEach((g) => captures.delete(g));
          walk(node.node);
        }
        break;
      }
      case 'ref':
        add(captures.get(node.index) ?? '');
        break;
    }
  };
  walk(ast.root);
  return dead ? null : out;
}

/**
 * Candidate distinte, più di quelle chieste perché la verifica ne scarta una parte. Prima i casi limite
 * (ripetizioni al minimo e al massimo), poi quelle casuali.
 */
export function generateCandidates(ast: Ast, random: Random, count: number, extra: number): string[] {
  const out = new Set<string>();
  const wanted = count * 3;
  let failure: TooLong | null = null;
  for (let i = 0; i < wanted * 10 && out.size < wanted; i++) {
    const mode: Mode = i < 2 ? 'min' : i < 4 ? 'max' : 'random';
    try {
      const s = generateOne(ast, random, mode, extra);
      if (s !== null) out.add(s);
    } catch (e) {
      if (!(e instanceof TooLong)) throw e;
      failure = e;
      // se non riesce nemmeno al minimo, insistere è inutile
      if (i < 2) break;
    }
  }
  if (out.size === 0 && failure) throw failure;
  return [...out];
}

export type Change = 'empty' | 'remove' | 'insert' | 'replace' | 'truncate' | 'append' | 'prepend' | 'swap' | 'case' | 'random';

export interface Mutation {
  value: string;
  change: Change;
  /** Posizione del carattere toccato (da 1), 0 se non serve. */
  at: number;
}

const POOL = ['a', 'Z', '0', '7', ' ', '_', '-', '.', '@', '!', '/', 'é', '\t', '\n'];

/** Variazioni delle stringhe buone: quali vengano davvero rifiutate lo decide la verifica. */
export function mutate(bases: readonly string[], random: Random, count: number): Mutation[] {
  const seen = new Set<string>(['']);
  const out: Mutation[] = [{ value: '', change: 'empty', at: 0 }];
  const kinds: Change[] = ['remove', 'insert', 'replace', 'truncate', 'append', 'prepend', 'swap', 'case', 'random'];
  const any = (): string => POOL[below(random, POOL.length)];
  for (let i = 0; i < count * 20 && out.length < count * 5; i++) {
    const chars = [...(bases.length ? bases[below(random, bases.length)] : '')];
    const change = kinds[i % kinds.length];
    const at = chars.length ? below(random, chars.length) : 0;
    let shown = at + 1;
    switch (change) {
      case 'remove':
        if (!chars.length) continue;
        chars.splice(at, 1);
        break;
      case 'insert':
        chars.splice(at, 0, any());
        break;
      case 'replace':
        if (!chars.length) continue;
        chars[at] = any();
        break;
      case 'truncate':
        if (chars.length < 2) continue;
        chars.pop();
        shown = 0;
        break;
      case 'append':
        chars.push(any());
        shown = 0;
        break;
      case 'prepend':
        chars.unshift(any());
        shown = 0;
        break;
      case 'swap':
        if (chars.length < 2 || at >= chars.length - 1) continue;
        [chars[at], chars[at + 1]] = [chars[at + 1], chars[at]];
        break;
      case 'case': {
        const c = chars[at] ?? '';
        const flipped = c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase();
        if (flipped === c) continue;
        chars[at] = flipped;
        break;
      }
      default:
        chars.length = 0;
        for (let n = 1 + below(random, 8); n > 0; n--) chars.push(any());
        shown = 0;
    }
    const value = chars.join('');
    if (seen.has(value) || value.length > MAX_LENGTH) continue;
    seen.add(value);
    out.push({ value, change, at: shown });
  }
  return out;
}

// --- verifica -------------------------------------------------------------------------------------------------

export interface VerifyRequest {
  source: string;
  flags: Flags;
  /** Vero: deve corrispondere la stringa intera. */
  full: boolean;
  match: string[];
  miss: string[];
}

export type Verdict = { list: 'match' | 'miss'; index: number; ok: boolean };

/** Controlla ogni candidata con la RegExp vera. Può non finire mai (backtracking): va eseguita in un Worker. */
export function verify(req: VerifyRequest, emit: (v: Verdict) => void): void {
  const flags = (['i', 's', 'u'] as const).filter((f) => req.flags[f]).join('');
  const re = new RegExp(req.full ? `^(?:${req.source})$` : req.source, flags);
  // alternate, così allo scadere del tempo ci sono risultati di entrambi gli elenchi
  for (let i = 0; i < Math.max(req.match.length, req.miss.length); i++) {
    if (i < req.match.length) emit({ list: 'match', index: i, ok: re.test(req.match[i]) });
    if (i < req.miss.length) emit({ list: 'miss', index: i, ok: re.test(req.miss[i]) });
  }
}

/** Messaggio di sintassi di `new RegExp`, o stringa vuota se l'espressione è valida. */
export function syntaxError(source: string, flags: Flags): string {
  try {
    new RegExp(source, (['i', 's', 'u'] as const).filter((f) => flags[f]).join(''));
    return '';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Stringa con i caratteri invisibili scritti come escape. */
export function visible(s: string): string {
  return s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\u00a0]/gu, (c) => {
    if (c === '\n') return '\\n';
    if (c === '\t') return '\\t';
    if (c === '\r') return '\\r';
    const cp = c.codePointAt(0) as number;
    return cp > 0xffff ? `\\u{${cp.toString(16)}}` : `\\u${cp.toString(16).padStart(4, '0')}`;
  });
}
