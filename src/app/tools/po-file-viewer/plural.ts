// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Analizzatore dell'espressione di Plural-Forms (un sottoinsieme del C, come in gettext). Niente eval.

export type PluralFn = (n: number) => number;

export interface PluralForms {
  nplurals: number;
  expression: string;
  select: PluralFn;
}

const MAX_LENGTH = 1000;
const MAX_DEPTH = 100;
/** Operatori binari dal meno al più legato. */
const LEVELS: readonly (readonly string[])[] = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];

function apply(op: string, a: number, b: number): number {
  switch (op) {
    case '||': return a || b ? 1 : 0;
    case '&&': return a && b ? 1 : 0;
    case '==': return a === b ? 1 : 0;
    case '!=': return a !== b ? 1 : 0;
    case '<': return a < b ? 1 : 0;
    case '>': return a > b ? 1 : 0;
    case '<=': return a <= b ? 1 : 0;
    case '>=': return a >= b ? 1 : 0;
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b === 0 ? NaN : Math.trunc(a / b);
    default: return b === 0 ? NaN : a % b;
  }
}

/** Compila l'espressione in una funzione; null se la sintassi non è valida. */
export function compilePlural(source: string): PluralFn | null {
  if (source.length > MAX_LENGTH) return null;
  const tokens = source.match(/\d+|n|\|\||&&|==|!=|<=|>=|[-+*/%<>!?:()]|\S/g) ?? [];
  let pos = 0;
  let depth = 0;
  const fail = (): never => {
    throw new Error('plural');
  };
  const ternary = (): PluralFn => {
    if (++depth > MAX_DEPTH) fail();
    const cond = binary(0);
    let out = cond;
    if (tokens[pos] === '?') {
      pos++;
      const yes = ternary();
      if (tokens[pos++] !== ':') fail();
      const no = ternary();
      out = (n) => (cond(n) ? yes(n) : no(n));
    }
    depth--;
    return out;
  };
  const binary = (level: number): PluralFn => {
    if (level === LEVELS.length) return unary();
    let left = binary(level + 1);
    while (LEVELS[level].includes(tokens[pos] ?? '')) {
      const op = tokens[pos++];
      const a = left;
      const b = binary(level + 1);
      // il corto circuito serve: «n && 10 % n» non deve dividere per zero
      if (op === '&&') left = (n) => (a(n) ? (b(n) ? 1 : 0) : 0);
      else if (op === '||') left = (n) => (a(n) ? 1 : b(n) ? 1 : 0);
      else left = (n) => apply(op, a(n), b(n));
    }
    return left;
  };
  const unary = (): PluralFn => {
    const t = tokens[pos++] ?? '';
    if (t === '!') {
      if (++depth > MAX_DEPTH) fail();
      const v = unary();
      depth--;
      return (n) => (v(n) ? 0 : 1);
    }
    if (t === '(') {
      const v = ternary();
      if (tokens[pos++] !== ')') fail();
      return v;
    }
    if (t === 'n') return (n) => n;
    if (/^\d+$/.test(t)) {
      const num = Number(t);
      return () => num;
    }
    return fail();
  };
  try {
    const fn = ternary();
    return pos === tokens.length ? fn : null;
  } catch {
    return null;
  }
}

/** Legge il valore dell'intestazione «nplurals=2; plural=(n != 1);». */
export function parsePluralForms(value: string): PluralForms | null {
  const m = /^\s*nplurals\s*=\s*(\d+)\s*;\s*plural\s*=([^;]+);?\s*$/.exec(value);
  if (!m) return null;
  const nplurals = Number(m[1]);
  const expression = m[2].trim();
  const select = compilePlural(expression);
  return select && nplurals >= 1 && nplurals <= 10 ? { nplurals, expression, select } : null;
}

/** Numeri di prova per ciascuna forma (0-1000 e un milione). `outOfRange` è il primo n con un indice non valido. */
export function pluralExamples(forms: PluralForms): { values: number[][]; outOfRange: number | null } {
  const values: number[][] = Array.from({ length: forms.nplurals }, () => []);
  let outOfRange: number | null = null;
  for (let i = 0; i <= 1001; i++) {
    const n = i === 1001 ? 1_000_000 : i;
    const k = forms.select(n);
    if (Number.isInteger(k) && k >= 0 && k < forms.nplurals) values[k].push(n);
    else outOfRange ??= n;
  }
  return { values, outOfRange };
}
