// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura: parser di espressioni booleane, tabella di verità, forme normali, Quine-McCluskey, equivalenza.

export const MAX_LENGTH = 500;
export const MAX_VARS = 10;
/** Oltre questo numero di variabili non si calcolano le forme minime. */
export const MAX_MIN_VARS = 6;
export const MAX_NAME = 20;
/** Colonne di sottoespressioni mostrate al massimo. */
export const MAX_SUBS = 24;

export type BinOp = 'and' | 'nand' | 'xor' | 'or' | 'nor' | 'imp' | 'iff';
export type Node =
  | { t: 'var'; name: string }
  | { t: 'const'; value: boolean }
  | { t: 'not'; a: Node }
  | { t: 'bin'; op: BinOp; a: Node; b: Node };

export type ErrorCode = 'empty' | 'tooLong' | 'char' | 'end' | 'unexpected' | 'paren' | 'name' | 'vars';

export class LogicError extends Error {
  constructor(
    readonly code: ErrorCode,
    /** Posizione (da 1) nel testo, 0 se non ha senso. */
    readonly pos = 0,
    readonly token = '',
  ) {
    super(code);
  }
}

type TokenType = BinOp | 'not' | 'post' | 'open' | 'close' | 'var' | 'const';
interface Token {
  type: TokenType;
  text: string;
  pos: number;
}

/** Simboli, dal più lungo al più corto. */
const SYMBOLS: readonly (readonly [string, TokenType])[] = [
  ['<->', 'iff'], ['<=>', 'iff'], ['->', 'imp'], ['=>', 'imp'], ['==', 'iff'], ['!=', 'xor'], ['&&', 'and'], ['||', 'or'],
  ['&', 'and'], ['∧', 'and'], ['·', 'and'], ['*', 'and'], ['|', 'or'], ['∨', 'or'], ['+', 'or'], ['^', 'xor'], ['⊕', 'xor'],
  ['!', 'not'], ['~', 'not'], ['¬', 'not'], ['↑', 'nand'], ['↓', 'nor'], ['→', 'imp'], ['⇒', 'imp'], ['↔', 'iff'], ['⇔', 'iff'],
  ['≡', 'iff'], ['=', 'iff'], ['(', 'open'], [')', 'close'], ["'", 'post'], ['’', 'post'],
];

const WORDS = new Map<string, TokenType>([
  ['not', 'not'], ['non', 'not'], ['and', 'and'], ['nand', 'nand'], ['or', 'or'], ['nor', 'nor'], ['xor', 'xor'],
  ['xnor', 'iff'], ['implies', 'imp'], ['implica', 'imp'], ['iff', 'iff'], ['sse', 'iff'],
]);
const CONSTANTS = new Map<string, boolean>([['0', false], ['1', true], ['true', true], ['false', false], ['vero', true], ['falso', false]]);

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  const word = /[\p{L}\p{N}_]+/uy;
  let i = 0;
  while (i < src.length) {
    if (/\s/.test(src[i])) {
      i++;
      continue;
    }
    word.lastIndex = i;
    const w = word.exec(src)?.[0];
    if (w) {
      const low = w.toLowerCase();
      const op = WORDS.get(low);
      if (op) out.push({ type: op, text: w, pos: i + 1 });
      else if (CONSTANTS.has(low)) out.push({ type: 'const', text: low, pos: i + 1 });
      else if (/^\p{L}/u.test(w) && w.length <= MAX_NAME) out.push({ type: 'var', text: w, pos: i + 1 });
      else throw new LogicError('name', i + 1, w.slice(0, MAX_NAME));
      i += w.length;
      continue;
    }
    const sym = SYMBOLS.find(([s]) => src.startsWith(s, i));
    if (!sym) throw new LogicError('char', i + 1, String.fromCodePoint(src.codePointAt(i)!));
    out.push({ type: sym[1], text: sym[0], pos: i + 1 });
    i += sym[0].length;
  }
  return out;
}

/** Livelli di precedenza, dal più debole: ↔, →, ∨/↓, ⊕, ∧/↑. La negazione lega più di tutti. */
const PREC: Record<BinOp, number> = { iff: 1, imp: 2, or: 3, nor: 3, xor: 4, and: 5, nand: 5 };
const NOT_PREC = 6;

export function parse(src: string): Node {
  if (src.length > MAX_LENGTH) throw new LogicError('tooLong');
  const tokens = tokenize(src);
  if (tokens.length === 0) throw new LogicError('empty');
  let i = 0;

  const unary = (): Node => {
    const tk = tokens[i];
    if (!tk) throw new LogicError('end');
    i++;
    let node: Node;
    if (tk.type === 'not') return { t: 'not', a: unary() };
    if (tk.type === 'var') node = { t: 'var', name: tk.text };
    else if (tk.type === 'const') node = { t: 'const', value: CONSTANTS.get(tk.text)! };
    else if (tk.type === 'open') {
      node = binary(1);
      if (tokens[i]?.type !== 'close') {
        if (tokens[i]) throw new LogicError('unexpected', tokens[i].pos, tokens[i].text);
        throw new LogicError('paren', tk.pos);
      }
      i++;
    } else throw new LogicError('unexpected', tk.pos, tk.text);
    while (tokens[i]?.type === 'post') {
      i++;
      node = { t: 'not', a: node };
    }
    return node;
  };

  const binary = (min: number): Node => {
    let left = unary();
    for (;;) {
      const type = tokens[i]?.type;
      if (!type || !(type in PREC)) return left;
      const op = type as BinOp;
      if (PREC[op] < min) return left;
      i++;
      // l'implicazione associa a destra, gli altri a sinistra
      left = { t: 'bin', op, a: left, b: binary(op === 'imp' ? PREC[op] : PREC[op] + 1) };
    }
  };

  const root = binary(1);
  const extra = tokens[i];
  if (extra) throw new LogicError(extra.type === 'close' ? 'paren' : 'unexpected', extra.pos, extra.text);
  return root;
}

/** Variabili in ordine alfabetico (x2 prima di x10). */
export function variables(...nodes: Node[]): string[] {
  const names = new Set<string>();
  const walk = (n: Node): void => {
    if (n.t === 'var') names.add(n.name);
    else if (n.t === 'not') walk(n.a);
    else if (n.t === 'bin') {
      walk(n.a);
      walk(n.b);
    }
  };
  nodes.forEach(walk);
  if (names.size > MAX_VARS) throw new LogicError('vars');
  return [...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

const APPLY: Record<BinOp, (a: boolean, b: boolean) => boolean> = {
  and: (a, b) => a && b,
  nand: (a, b) => !(a && b),
  xor: (a, b) => a !== b,
  or: (a, b) => a || b,
  nor: (a, b) => !(a || b),
  imp: (a, b) => !a || b,
  iff: (a, b) => a === b,
};

export function evaluate(node: Node, env: ReadonlyMap<string, boolean>): boolean {
  switch (node.t) {
    case 'var':
      return env.get(node.name) ?? false;
    case 'const':
      return node.value;
    case 'not':
      return !evaluate(node.a, env);
    case 'bin':
      return APPLY[node.op](evaluate(node.a, env), evaluate(node.b, env));
  }
}

/** Valori delle variabili nella riga `row`: la prima variabile è il bit più significativo. */
export function rowValues(vars: readonly string[], row: number): boolean[] {
  return vars.map((_, i) => ((row >> (vars.length - 1 - i)) & 1) === 1);
}

export function truthValues(node: Node, vars: readonly string[]): boolean[] {
  return Array.from({ length: 1 << vars.length }, (_, row) => {
    const values = rowValues(vars, row);
    return evaluate(node, new Map(vars.map((v, i) => [v, values[i]])));
  });
}

export type Notation = 'logic' | 'code' | 'algebra';
interface Glyphs {
  ops: Record<BinOp, string>;
  not: string;
  postfix: boolean;
}
const GLYPHS: Record<Notation, Glyphs> = {
  logic: { ops: { and: '∧', nand: '↑', xor: '⊕', or: '∨', nor: '↓', imp: '→', iff: '↔' }, not: '¬', postfix: false },
  code: { ops: { and: '&&', nand: 'nand', xor: '^', or: '||', nor: 'nor', imp: '->', iff: '<->' }, not: '!', postfix: false },
  algebra: { ops: { and: '·', nand: '↑', xor: '⊕', or: '+', nor: '↓', imp: '→', iff: '↔' }, not: "'", postfix: true },
};

export function format(node: Node, notation: Notation): string {
  const g = GLYPHS[notation];
  const walk = (n: Node): string => {
    switch (n.t) {
      case 'var':
        return n.name;
      case 'const':
        return n.value ? '1' : '0';
      case 'not': {
        const inner = n.a.t === 'bin' ? `(${walk(n.a)})` : walk(n.a);
        return g.postfix ? inner + g.not : g.not + inner;
      }
      case 'bin': {
        const side = (child: Node, right: boolean): string => {
          const s = walk(child);
          if (child.t !== 'bin') return s;
          const diff = PREC[child.op] - PREC[n.op];
          // allo stesso livello le parentesi servono se l'ordine conta o se gli operatori sono diversi
          const same = child.op === n.op && (n.op === 'and' || n.op === 'or' || n.op === 'xor' || n.op === 'iff' ? true : n.op === 'imp' && right);
          return diff > 0 || (diff === 0 && same) ? s : `(${s})`;
        };
        return `${side(n.a, false)} ${g.ops[n.op]} ${side(n.b, true)}`;
      }
    }
  };
  return walk(node);
}

/** Sottoespressioni composte, dalle più interne, senza doppioni e senza l'espressione intera. */
export function subexpressions(root: Node): Node[] {
  const seen = new Map<string, Node>();
  const walk = (n: Node): void => {
    if (n.t === 'var' || n.t === 'const') return;
    if (n.t === 'not') walk(n.a);
    else {
      walk(n.a);
      walk(n.b);
    }
    const id = format(n, 'logic');
    if (!seen.has(id)) seen.set(id, n);
  };
  walk(root);
  seen.delete(format(root, 'logic'));
  return [...seen.values()];
}

/** Prodotto di letterali: `mask` segna le variabili eliminate, `value` i valori di quelle rimaste. */
export interface Implicant {
  value: number;
  mask: number;
}

const covers = (p: Implicant, m: number): boolean => (m & ~p.mask) === p.value;
const bitCount = (x: number): number => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};

/** Implicanti primi (primo passo di Quine-McCluskey). */
export function primeImplicants(minterms: readonly number[], n: number): Implicant[] {
  let level: Implicant[] = minterms.map((value) => ({ value, mask: 0 }));
  const primes: Implicant[] = [];
  while (level.length > 0) {
    const keys = new Set(level.map((p) => `${p.value}/${p.mask}`));
    const used = new Set<string>();
    const next = new Map<string, Implicant>();
    for (const p of level) {
      for (let bit = 1; bit < 1 << n; bit <<= 1) {
        if (p.mask & bit || p.value & bit) continue;
        const other = `${p.value | bit}/${p.mask}`;
        if (!keys.has(other)) continue;
        used.add(`${p.value}/${p.mask}`);
        used.add(other);
        next.set(`${p.value}/${p.mask | bit}`, { value: p.value, mask: p.mask | bit });
      }
    }
    primes.push(...level.filter((p) => !used.has(`${p.value}/${p.mask}`)));
    level = [...next.values()];
  }
  return primes;
}

const SEARCH_BUDGET = 100_000;

export interface Minimal {
  terms: Implicant[];
  /** Falso se la ricerca si è fermata prima di dimostrare che il risultato è il più corto. */
  exact: boolean;
}

/** Copertura minima (meno termini, poi meno letterali) con ricerca a limiti sugli implicanti primi. */
export function minimize(minterms: readonly number[], n: number): Minimal {
  const primes = primeImplicants(minterms, n);
  const cost = primes.map((p) => 1000 + n - bitCount(p.mask));
  const covering = new Map(minterms.map((m) => [m, primes.map((_, i) => i).filter((i) => covers(primes[i], m))]));

  // soluzione di partenza avida
  let best: number[] = [];
  let rest = [...minterms];
  while (rest.length > 0) {
    let pick = 0;
    let score = -1;
    primes.forEach((p, i) => {
      const c = rest.filter((m) => covers(p, m)).length;
      const s = c * 10_000 - cost[i];
      if (c > 0 && s > score) {
        score = s;
        pick = i;
      }
    });
    best.push(pick);
    rest = rest.filter((m) => !covers(primes[pick], m));
  }
  let bestCost = best.reduce((s, i) => s + cost[i], 0);
  let nodes = 0;
  let exact = true;

  const search = (uncovered: number[], chosen: number[], total: number): void => {
    if (uncovered.length === 0) {
      if (total < bestCost) {
        bestCost = total;
        best = [...chosen];
      }
      return;
    }
    if (++nodes > SEARCH_BUDGET) {
      exact = false;
      return;
    }
    const sorted = [...uncovered].sort((a, b) => covering.get(a)!.length - covering.get(b)!.length);
    // limite inferiore: mintermini che non hanno implicanti in comune richiedono termini distinti
    const taken = new Set<number>();
    let bound = 0;
    for (const m of sorted) {
      const list = covering.get(m)!;
      if (list.some((i) => taken.has(i))) continue;
      list.forEach((i) => taken.add(i));
      bound += Math.min(...list.map((i) => cost[i]));
    }
    if (total + bound >= bestCost) return;
    for (const i of covering.get(sorted[0])!) {
      chosen.push(i);
      search(
        uncovered.filter((m) => !covers(primes[i], m)),
        chosen,
        total + cost[i],
      );
      chosen.pop();
    }
  };
  search([...minterms], [], 0);

  // prima i termini con le prime variabili
  const fixed = (p: Implicant) => ~p.mask & ((1 << n) - 1);
  const terms = best.map((i) => primes[i]).sort((a, b) => fixed(b) - fixed(a) || b.value - a.value);
  return { terms, exact };
}

function literals(p: Implicant, vars: readonly string[], invert: boolean): Node[] {
  const out: Node[] = [];
  vars.forEach((name, i) => {
    const bit = 1 << (vars.length - 1 - i);
    if (p.mask & bit) return;
    const positive = ((p.value & bit) !== 0) !== invert;
    out.push(positive ? { t: 'var', name } : { t: 'not', a: { t: 'var', name } });
  });
  return out;
}

const chain = (op: 'and' | 'or', nodes: Node[]): Node => nodes.reduce((a, b) => ({ t: 'bin', op, a, b }));

/** Somma di prodotti dagli implicanti dei mintermini. */
export function sumOfProducts(terms: readonly Implicant[], vars: readonly string[], notation: Notation): string {
  if (terms.length === 0) return '0';
  const parts = terms.map((p) => {
    const l = literals(p, vars, false);
    if (l.length === 0) return '1';
    const s = format(chain('and', l), notation);
    return terms.length > 1 && l.length > 1 ? `(${s})` : s;
  });
  return parts.join(` ${GLYPHS[notation].ops.or} `);
}

/** Prodotto di somme dagli implicanti dei maxtermini (righe false): ogni letterale va invertito. */
export function productOfSums(terms: readonly Implicant[], vars: readonly string[], notation: Notation): string {
  if (terms.length === 0) return '1';
  const parts = terms.map((p) => {
    const l = literals(p, vars, true);
    if (l.length === 0) return '0';
    const s = format(chain('or', l), notation);
    return terms.length > 1 && l.length > 1 ? `(${s})` : s;
  });
  return parts.join(` ${GLYPHS[notation].ops.and} `);
}

export function rowsWhere(values: readonly boolean[], wanted: boolean): number[] {
  return values.flatMap((v, i) => (v === wanted ? [i] : []));
}

export type Kind = 'tautology' | 'contradiction' | 'contingency';
export function classify(values: readonly boolean[]): Kind {
  if (values.every(Boolean)) return 'tautology';
  return values.some(Boolean) ? 'contingency' : 'contradiction';
}

export interface Equivalence {
  vars: string[];
  /** Numero di righe in cui le due espressioni differiscono. */
  different: number;
  /** Prima riga diversa, con i valori delle variabili e i due risultati. */
  example: { values: boolean[]; a: boolean; b: boolean } | null;
}

export function compare(a: Node, b: Node): Equivalence {
  const vars = variables(a, b);
  const va = truthValues(a, vars);
  const vb = truthValues(b, vars);
  const diff = va.flatMap((v, i) => (v === vb[i] ? [] : [i]));
  const first = diff[0];
  return {
    vars,
    different: diff.length,
    example: first === undefined ? null : { values: rowValues(vars, first), a: va[first], b: vb[first] },
  };
}

export function toCsv(header: readonly string[], rows: readonly (readonly string[])[], separator: ',' | ';'): string {
  const line = (cells: readonly string[]) => cells.map((c) => `"${c.replace(/"/g, '""')}"`).join(separator);
  return [header, ...rows].map(line).join('\r\n') + '\r\n';
}
