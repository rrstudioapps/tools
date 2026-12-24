// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Specificità dei selettori CSS secondo Selectors Level 4 (§17). Logica pura. */

/** [A, B, C]: ID; classi, attributi e pseudo-classi; elementi e pseudo-elementi. */
export type Spec = [number, number, number];

export type PartKind =
  | 'id' | 'class' | 'attr' | 'pseudoClass' | 'pseudoElement' | 'type' | 'universal'
  | 'is' | 'not' | 'has' | 'where' | 'nth' | 'host' | 'slotted' | 'nesting';

export interface Part {
  text: string;
  kind: PartKind;
  spec: Spec;
  /** Selettore più specifico tra gli argomenti, quando è lui a decidere il valore. */
  best?: string;
}

export type SpecError = 'empty' | 'syntax' | 'combinator' | 'unclosed' | 'ident' | 'deep';

export type Analysis =
  | { ok: true; selector: string; spec: Spec; parts: Part[] }
  | { ok: false; selector: string; error: SpecError; pos: number };

export const MAX_INPUT = 20_000;
export const MAX_SELECTORS = 200;
const MAX_DEPTH = 20;

/** Pseudo-elementi che si possono scrivere anche con un solo due punti (CSS 2). */
const LEGACY_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);

class Fail extends Error {
  constructor(readonly code: SpecError, readonly pos: number) {
    super(code);
  }
}

export function compareSpec(a: Spec, b: Spec): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

const add = (a: Spec, b: Spec): Spec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export const formatSpec = (s: Spec): string => `(${s[0]}, ${s[1]}, ${s[2]})`;

const isSpace = (c: string): boolean => c !== '' && ' \t\n\r\f'.includes(c);
const isNameChar = (c: string): boolean => c !== '' && (/[A-Za-z0-9_-]/.test(c) || c.charCodeAt(0) >= 0x80);

/** Salta una stringa tra virgolette a partire da `i`; restituisce l'indice dopo la chiusura. */
function skipString(s: string, i: number): number {
  const q = s[i];
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === q) return j + 1;
  }
  throw new Fail('unclosed', i);
}

/** Divide sui separatori di primo livello (fuori da parentesi, stringhe ed escape). */
export function splitTop(s: string, separators: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') i++;
    else if (c === '"' || c === "'") {
      try {
        i = skipString(s, i) - 1;
      } catch {
        // stringa aperta: la segnalerà l'analisi del singolo selettore
        break;
      }
    } else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0 && separators.includes(c)) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/** Sostituisce i commenti con uno spazio, senza toccare le stringhe. */
export function stripComments(s: string): string {
  return s.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\\[\s\S])|\/\*[\s\S]*?(?:\*\/|$)/g, (_, keep: string | undefined) => keep ?? ' ');
}

class Parser {
  i = 0;
  constructor(private readonly s: string, private readonly depth: number) {}

  private peek(k = 0): string {
    return this.s[this.i + k] ?? '';
  }

  private fail(code: SpecError = 'syntax'): never {
    throw new Fail(code, this.i);
  }

  private spaces(): boolean {
    const start = this.i;
    while (isSpace(this.peek())) this.i++;
    return this.i > start;
  }

  private startsIdent(k = 0): boolean {
    const c = this.peek(k);
    if (c === '\\') return this.peek(k + 1) !== '';
    if (c === '-') {
      const d = this.peek(k + 1);
      return d === '-' || d === '\\' || /[A-Za-z_]/.test(d) || d.charCodeAt(0) >= 0x80;
    }
    return /[A-Za-z_]/.test(c) || c.charCodeAt(0) >= 0x80;
  }

  private name(): void {
    for (;;) {
      const c = this.peek();
      if (c === '\\') {
        const hex = /^[0-9a-fA-F]{1,6}[ \t\n\r\f]?/.exec(this.s.slice(this.i + 1, this.i + 8));
        if (!hex && this.peek(1) === '') this.fail('ident');
        this.i += 1 + (hex ? hex[0].length : 1);
      } else if (isNameChar(c)) this.i++;
      else return;
    }
  }

  private ident(): string {
    if (!this.startsIdent()) this.fail('ident');
    const start = this.i;
    this.name();
    return this.s.slice(start, this.i);
  }

  /** Contenuto di una coppia di parentesi (tonde o quadre), con `i` sulla parentesi aperta. */
  private block(close: string): string {
    const open = this.i;
    const stack = [close];
    for (this.i++; this.i < this.s.length; this.i++) {
      const c = this.s[this.i];
      if (c === '\\') this.i++;
      else if (c === '"' || c === "'") this.i = skipString(this.s, this.i) - 1;
      else if (c === '(') stack.push(')');
      else if (c === '[') stack.push(']');
      else if (c === stack[stack.length - 1]) {
        stack.pop();
        if (!stack.length) return this.s.slice(open + 1, this.i++);
      } else if (c === ')' || c === ']') this.fail();
    }
    this.i = open;
    return this.fail('unclosed');
  }

  /** Selettore complesso intero; `relative` ammette un combinatore iniziale (argomenti di :has). */
  complex(relative: boolean): { spec: Spec; parts: Part[] } {
    const parts: Part[] = [];
    this.spaces();
    if (this.peek() === '') this.fail('empty');
    if (relative) this.combinator();
    for (;;) {
      this.compound(parts);
      const spaced = this.spaces();
      if (this.peek() === '') break;
      if (!this.combinator() && !spaced) this.fail();
    }
    return { spec: parts.reduce<Spec>((acc, p) => add(acc, p.spec), [0, 0, 0]), parts };
  }

  private combinator(): boolean {
    const c = this.peek();
    if (c === '>' || c === '+' || c === '~') this.i++;
    else if (c === '|' && this.peek(1) === '|') this.i += 2;
    else return false;
    this.spaces();
    if (this.peek() === '') this.fail('combinator');
    return true;
  }

  private compound(parts: Part[]): void {
    const before = parts.length;
    this.typeSelector(parts);
    for (;;) {
      const c = this.peek();
      const start = this.i;
      if (c === '#') {
        this.i++;
        if (!isNameChar(this.peek()) && this.peek() !== '\\') this.fail('ident');
        this.ident();
        parts.push({ text: this.s.slice(start, this.i), kind: 'id', spec: [1, 0, 0] });
      } else if (c === '.') {
        this.i++;
        this.ident();
        parts.push({ text: this.s.slice(start, this.i), kind: 'class', spec: [0, 1, 0] });
      } else if (c === '[') {
        const body = this.block(']').trim();
        if (!/^(?:(?:[^\s|=~^$*"'[\]]+|\*)?\|)?[^\s|=~^$*"'[\]]+\s*(?:[~|^$*]?=\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s"'=[\]]+)(?:\s+[iIsS])?)?$/.test(body)) {
          this.i = start;
          this.fail();
        }
        parts.push({ text: this.s.slice(start, this.i), kind: 'attr', spec: [0, 1, 0] });
      } else if (c === ':') {
        parts.push(this.pseudo());
      } else if (c === '&') {
        this.i++;
        parts.push({ text: '&', kind: 'nesting', spec: [0, 0, 0] });
      } else break;
    }
    if (parts.length === before) this.fail(this.peek() === '' || '>+~'.includes(this.peek()) ? 'combinator' : 'syntax');
  }

  /** Selettore di tipo o universale, con l'eventuale spazio dei nomi (`ns|a`, `*|*`, `|a`). */
  private typeSelector(parts: Part[]): void {
    const start = this.i;
    let universal = false;
    const one = (): boolean => {
      if (this.peek() === '*') {
        this.i++;
        universal = true;
      } else if (this.startsIdent()) {
        this.name();
        universal = false;
      } else return false;
      return true;
    };
    const first = one();
    if (this.peek() === '|' && this.peek(1) !== '|') {
      this.i++;
      if (!one()) this.fail('ident');
    } else if (!first) return;
    parts.push({ text: this.s.slice(start, this.i), kind: universal ? 'universal' : 'type', spec: [0, 0, universal ? 0 : 1] });
  }

  private pseudo(): Part {
    const start = this.i;
    this.i++;
    const element = this.peek() === ':';
    if (element) this.i++;
    const name = this.ident().toLowerCase();
    const arg = this.peek() === '(' ? this.block(')') : null;
    const text = this.s.slice(start, this.i);
    if (element || LEGACY_ELEMENTS.has(name)) {
      if (name === 'slotted' && arg !== null) {
        const best = this.most([arg], false);
        return { text, kind: 'slotted', spec: add([0, 0, 1], best.spec), best: best.text };
      }
      // ::view-transition-group(*) e simili: con «*» non contano
      const zero = name.startsWith('view-transition-') && arg?.trim() === '*';
      return { text, kind: 'pseudoElement', spec: [0, 0, zero ? 0 : 1] };
    }
    if (arg === null) return { text, kind: 'pseudoClass', spec: [0, 1, 0] };
    if (name === 'is' || name === 'matches' || name === '-webkit-any' || name === '-moz-any' || name === 'not' || name === 'has') {
      const best = this.most(splitTop(arg, ','), name === 'has');
      return { text, kind: name === 'not' ? 'not' : name === 'has' ? 'has' : 'is', spec: best.spec, best: best.text };
    }
    if (name === 'where') {
      this.most(splitTop(arg, ','), false);
      return { text, kind: 'where', spec: [0, 0, 0] };
    }
    if (name === 'nth-child' || name === 'nth-last-child') {
      const of = /^([\s\S]*?)\sof(?=[\s.#:[*])([\s\S]*)$/i.exec(arg);
      const nth = (of ? of[1] : arg).trim();
      if (!/^(?:odd|even|[+-]?\d+|[+-]?\d*n(?:\s*[+-]\s*\d+)?)$/i.test(nth)) this.fail();
      if (!of) return { text, kind: 'pseudoClass', spec: [0, 1, 0] };
      const best = this.most(splitTop(of[2], ','), false);
      return { text, kind: 'nth', spec: add([0, 1, 0], best.spec), best: best.text };
    }
    if (name === 'host' || name === 'host-context') {
      const best = this.most([arg], false);
      return { text, kind: 'host', spec: add([0, 1, 0], best.spec), best: best.text };
    }
    return { text, kind: 'pseudoClass', spec: [0, 1, 0] };
  }

  /** Il più specifico di un elenco di selettori complessi. */
  private most(list: string[], relative: boolean): { spec: Spec; text: string } {
    if (this.depth >= MAX_DEPTH) this.fail('deep');
    let best: { spec: Spec; text: string } | null = null;
    for (const item of list) {
      let spec: Spec;
      try {
        spec = new Parser(item, this.depth + 1).complex(relative).spec;
      } catch (e) {
        // la posizione interna è relativa all'argomento: si segnala quella della pseudo-classe che lo contiene
        if (e instanceof Fail) this.fail(e.code);
        throw e;
      }
      if (!best || compareSpec(spec, best.spec) > 0) best = { spec, text: item.trim() };
    }
    return best ?? this.fail('empty');
  }
}

export function analyzeSelector(input: string): Analysis {
  const selector = input.trim();
  try {
    const { spec, parts } = new Parser(selector, 0).complex(false);
    return { ok: true, selector, spec, parts };
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    return { ok: false, selector, error: e.code, pos: Math.min(e.pos, selector.length) + 1 };
  }
}

export interface ListResult {
  items: Analysis[];
  /** true se l'input è stato tagliato a MAX_SELECTORS o MAX_INPUT. */
  truncated: boolean;
}

/** Un selettore per riga oppure separati da virgole. */
export function analyzeList(input: string): ListResult {
  const text = stripComments(input.slice(0, MAX_INPUT));
  const all = splitTop(text, ',\n').map((s) => s.trim()).filter((s) => s !== '');
  return { items: all.slice(0, MAX_SELECTORS).map(analyzeSelector), truncated: all.length > MAX_SELECTORS || input.length > MAX_INPUT };
}

export type Ranked = Extract<Analysis, { ok: true }> & {
  /** Posizione nell'elenco scritto (da 1). */
  n: number;
  /** true per chi vince a parità di tutto il resto: specificità più alta, poi l'ultimo scritto. */
  wins: boolean;
};

export function rank(items: Analysis[], order: 'spec' | 'input'): Ranked[] {
  const valid = items.flatMap((a, i) => (a.ok ? [{ ...a, n: i + 1, wins: false }] : []));
  const sorted = [...valid].sort((a, b) => compareSpec(b.spec, a.spec) || b.n - a.n);
  if (sorted.length > 1) sorted[0].wins = true;
  return order === 'spec' ? sorted : valid;
}
