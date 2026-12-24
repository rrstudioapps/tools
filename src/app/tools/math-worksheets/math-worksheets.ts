// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Schede di aritmetica ripetibili da un seme: intere, frazioni semplici e tavola pitagorica. */
import { rng, shuffled } from '../bingo-card-generator/bingo-card-generator';

export const OPS = ['add', 'sub', 'mul', 'div', 'frac'] as const;
export type Op = (typeof OPS)[number];
export type Carry = 'any' | 'with' | 'without';

export const MAX_NUMBER = 9999;
export const MAX_COUNT = 200;
export const MAX_SEED = 999_999;
export const MIN_DEN = 2;
export const MAX_DEN = 20;
export const MIN_TABLE = 5;
export const MAX_TABLE = 20;
/** Fino a questa dimensione lo spazio degli esercizi si elenca tutto: niente doppioni finché ce ne sono di nuovi. */
const ENUMERATE = 40_000;

export interface Range {
  min: number;
  max: number;
}

export interface Options {
  ops: readonly Op[];
  /** Primo numero; nella divisione è il quoziente. */
  a: Range;
  /** Secondo numero; nella divisione è il divisore. */
  b: Range;
  carry: Carry;
  remainder: boolean;
  sameDen: boolean;
  maxDen: number;
  count: number;
  seed: number;
}

export interface Fraction {
  n: number;
  d: number;
}

export type Exercise =
  | { op: 'add' | 'sub' | 'mul'; a: number; b: number; result: number }
  | { op: 'div'; a: number; b: number; result: number; rest: number }
  | { op: 'frac'; sign: '+' | '-'; x: Fraction; y: Fraction; result: Fraction };

export interface Worksheet {
  exercises: Exercise[];
  /** Vero se è stato necessario ripetere degli esercizi. */
  repeated: boolean;
  /** Operazioni per cui gli intervalli non danno nessun esercizio. */
  empty: Op[];
}

/** C'è almeno un riporto sommando in colonna. */
export function hasCarry(a: number, b: number): boolean {
  let carry = 0;
  while (a > 0 || b > 0) {
    carry = (a % 10) + (b % 10) + carry >= 10 ? 1 : 0;
    if (carry) return true;
    a = Math.floor(a / 10);
    b = Math.floor(b / 10);
  }
  return false;
}

/** C'è almeno un prestito sottraendo b da a (a ≥ b): basta che una cifra di b superi quella di a. */
export function hasBorrow(a: number, b: number): boolean {
  while (b > 0) {
    if (a % 10 < b % 10) return true;
    a = Math.floor(a / 10);
    b = Math.floor(b / 10);
  }
  return false;
}

export function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

export function simplify(n: number, d: number): Fraction {
  const g = gcd(n, d) || 1;
  return { n: n / g, d: d / g };
}

const wants = (carry: Carry, has: boolean) => carry === 'any' || (carry === 'with') === has;

/** Esercizio dai due numeri pescati, o `null` se non rispetta le regole. `r` è il resto (solo divisione). */
function build(op: 'add' | 'sub' | 'mul' | 'div', a: number, b: number, r: number, o: Options): Exercise | null {
  if (op === 'add') return wants(o.carry, hasCarry(a, b)) ? { op, a, b, result: a + b } : null;
  if (op === 'sub') {
    const [hi, lo] = a >= b ? [a, b] : [b, a];
    return wants(o.carry, hasBorrow(hi, lo)) ? { op, a: hi, b: lo, result: hi - lo } : null;
  }
  if (op === 'mul') return { op, a, b, result: a * b };
  if (b === 0 || r >= b) return null;
  return { op, a: a * b + r, b, result: a, rest: r };
}

/** Chiave per riconoscere i doppioni: 3 + 4 e 4 + 3 sono lo stesso esercizio. */
export function exerciseKey(e: Exercise): string {
  if (e.op === 'frac') {
    const x = `${e.x.n}/${e.x.d}`;
    const y = `${e.y.n}/${e.y.d}`;
    return e.sign === '+' ? `+${[x, y].sort().join()}` : `-${x},${y}`;
  }
  if (e.op === 'add' || e.op === 'mul') return `${e.op}${Math.min(e.a, e.b)},${Math.max(e.a, e.b)}`;
  return `${e.op}${e.a},${e.b}`;
}

function properFractions(maxDen: number): Fraction[] {
  const out: Fraction[] = [];
  for (let d = MIN_DEN; d <= maxDen; d++) for (let n = 1; n < d; n++) if (gcd(n, d) === 1) out.push({ n, d });
  return out;
}

function fraction(sign: '+' | '-', x: Fraction, y: Fraction): Exercise {
  // nella sottrazione il risultato è sempre positivo
  if (sign === '-' && x.n * y.d < y.n * x.d) [x, y] = [y, x];
  const n = sign === '+' ? x.n * y.d + y.n * x.d : x.n * y.d - y.n * x.d;
  return { op: 'frac', sign, x, y, result: simplify(n, x.d * y.d) };
}

/** Tutti gli esercizi di frazioni con denominatore fino a `maxDen` (con lo stesso denominatore o diversi). */
function allFractions(o: Options): Exercise[] {
  const list: Exercise[] = [];
  const same = o.sameDen;
  // con lo stesso denominatore servono anche frazioni come 2/4, altrimenti le coppie sono troppo poche
  const fractions: Fraction[] = [];
  if (same) for (let d = MIN_DEN; d <= o.maxDen; d++) for (let n = 1; n < d; n++) fractions.push({ n, d });
  else fractions.push(...properFractions(o.maxDen));
  for (const x of fractions) {
    for (const y of fractions) {
      if ((x.d === y.d) !== same) continue;
      list.push(fraction('+', x, y));
      if (x.n * y.d > y.n * x.d) list.push(fraction('-', x, y));
    }
  }
  return list;
}

function unique(list: Exercise[]): Exercise[] {
  const seen = new Map<string, Exercise>();
  for (const e of list) if (!seen.has(exerciseKey(e))) seen.set(exerciseKey(e), e);
  return [...seen.values()];
}

const size = (r: Range) => r.max - r.min + 1;

/** `n` esercizi di un tipo; `repeated` se si è dovuto ripescare. */
function pick(op: Op, n: number, o: Options, rnd: () => number): { list: Exercise[]; repeated: boolean } {
  let pool: Exercise[] | null = null;
  if (op === 'frac') pool = allFractions(o);
  else {
    const rests = op === 'div' && o.remainder ? Math.max(1, o.b.max) : 1;
    if (size(o.a) * size(o.b) * rests <= ENUMERATE) {
      pool = [];
      for (let a = o.a.min; a <= o.a.max; a++) {
        for (let b = o.b.min; b <= o.b.max; b++) {
          const top = op === 'div' && o.remainder ? Math.max(1, b) : 1;
          for (let r = 0; r < top; r++) {
            const e = build(op, a, b, r, o);
            if (e) pool.push(e);
          }
        }
      }
    }
  }
  const list: Exercise[] = [];
  if (pool) {
    const all = unique(pool);
    let repeated = false;
    let deal: Exercise[] = [];
    while (all.length && list.length < n) {
      if (!deal.length) {
        repeated = list.length > 0;
        deal = shuffled(all, rnd);
      }
      list.push(deal.pop()!);
    }
    return { list, repeated };
  }
  // spazio grande: si pesca a caso e si scartano i doppioni
  const draw = (r: Range) => r.min + Math.floor(rnd() * size(r));
  const seen = new Set<string>();
  let repeated = false;
  for (let tries = 0; list.length < n && tries < n * 500 && op !== 'frac'; tries++) {
    const a = draw(o.a);
    const b = draw(o.b);
    const r = op === 'div' && o.remainder && b > 0 ? Math.floor(rnd() * b) : 0;
    const e = build(op, a, b, r, o);
    if (!e || seen.has(exerciseKey(e))) continue;
    seen.add(exerciseKey(e));
    list.push(e);
  }
  for (let i = 0; list.length && list.length < n; i++) {
    repeated = true;
    list.push(list[i]);
  }
  return { list, repeated };
}

/** La scheda: gli esercizi si dividono in parti uguali fra le operazioni scelte e poi si mescolano. */
export function worksheet(o: Options): Worksheet {
  const rnd = rng(o.seed);
  const ops = OPS.filter((op) => o.ops.includes(op));
  const out: Worksheet = { exercises: [], repeated: false, empty: [] };
  let left = o.count;
  let remaining = ops.length;
  for (const op of ops) {
    const share = Math.ceil(left / remaining);
    remaining--;
    const { list, repeated } = pick(op, share, o, rnd);
    if (!list.length) out.empty.push(op);
    else left -= list.length;
    out.repeated ||= repeated;
    out.exercises.push(...list);
  }
  // se l'ultima operazione non dà esercizi, la quota passa alle altre
  if (left > 0 && out.exercises.length) {
    const other = ops.find((op) => !out.empty.includes(op))!;
    const more = pick(other, o.count - out.exercises.length + out.exercises.filter((e) => e.op === other).length, o, rnd);
    out.exercises = [...out.exercises.filter((e) => e.op !== other), ...more.list];
    out.repeated ||= more.repeated;
  }
  if (ops.length > 1) out.exercises = shuffled(out.exercises, rnd);
  return out;
}

/** Tavola pitagorica n × n. */
export function timesTable(n: number): number[][] {
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => (r + 1) * (c + 1)));
}

/** Numero intero scritto in un campo, fra i limiti; altrimenti `null`. */
export function parseInteger(text: string, min: number, max: number): number | null {
  const t = text.trim();
  if (!/^\d{1,7}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}
