// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Frazioni esatte con BigInt: lettura, operazioni, numeri misti e decimali periodici (logica pura). */

/** Frazione ridotta ai minimi termini, con denominatore sempre positivo. */
export interface Frac {
  n: bigint;
  d: bigint;
}

export type Op = 'add' | 'sub' | 'mul' | 'div';
export type InputForm = 'integer' | 'fraction' | 'mixed' | 'decimal' | 'periodic';
export type FracError = 'empty' | 'syntax' | 'zeroDen' | 'tooLong' | 'divZero';

export interface Parsed {
  form: InputForm;
  /** Frazione così come è scritta, non ancora semplificata (serve per i passaggi). */
  raw: Frac;
  value: Frac;
  /** Testo normalizzato (spazi ridotti, meno ASCII). */
  text: string;
}
export type ParseResult = ({ ok: true } & Parsed) | { ok: false; error: FracError };

/** Un passaggio del calcolo: chiave del testo (dizionario) e formula, uguale in ogni lingua. */
export interface Step {
  key: 'convert' | 'periodic' | 'common' | 'add' | 'sub' | 'mul' | 'div' | 'simplify';
  math: string;
}

export const MAX_INPUT = 100;
/** Cifre decimali massime calcolate: oltre, il periodo viene troncato. */
export const MAX_DECIMALS = 1000;

export function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export function frac(n: bigint, d = 1n): Frac {
  if (d === 0n) throw new RangeError('zero denominator');
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

export const add = (a: Frac, b: Frac): Frac => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Frac, b: Frac): Frac => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Frac, b: Frac): Frac => frac(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac): Frac => frac(a.n * b.d, a.d * b.n);

/** «n/d», oppure solo «n» per gli interi. */
export const formatFrac = (f: Frac): string => (f.d === 1n ? `${f.n}` : `${f.n}/${f.d}`);

/** Numero misto («-1 3/4»); null se la frazione è propria o intera. */
export function formatMixed(f: Frac): string | null {
  const abs = f.n < 0n ? -f.n : f.n;
  if (f.d === 1n || abs < f.d) return null;
  return `${f.n < 0n ? '-' : ''}${abs / f.d} ${abs % f.d}/${f.d}`;
}

export interface Decimal {
  negative: boolean;
  integer: string;
  /** Cifre dopo la virgola che non si ripetono. */
  fixed: string;
  /** Periodo (vuoto se il decimale è finito o troncato). */
  repeat: string;
  truncated: boolean;
}

/** Divisione in colonna: il periodo inizia quando un resto si ripresenta. */
export function toDecimal(f: Frac, max = MAX_DECIMALS): Decimal {
  const negative = f.n < 0n;
  const abs = negative ? -f.n : f.n;
  const integer = `${abs / f.d}`;
  let rest = abs % f.d;
  let digits = '';
  const seen = new Map<bigint, number>();
  while (rest !== 0n && digits.length < max) {
    const at = seen.get(rest);
    if (at !== undefined) return { negative, integer, fixed: digits.slice(0, at), repeat: digits.slice(at), truncated: false };
    seen.set(rest, digits.length);
    rest *= 10n;
    digits += `${rest / f.d}`;
    rest %= f.d;
  }
  // il resto può essersi ripetuto proprio all'ultima cifra consentita
  const at = seen.get(rest);
  if (at !== undefined) return { negative, integer, fixed: digits.slice(0, at), repeat: digits.slice(at), truncated: false };
  return { negative, integer, fixed: digits, repeat: '', truncated: rest !== 0n };
}

/** Il periodo sta fra parentesi: 1/6 → «0,1(6)». */
export function formatDecimal(d: Decimal, lang: 'it' | 'en'): string {
  const tail = d.fixed + (d.repeat ? `(${d.repeat})` : '') + (d.truncated ? '…' : '');
  return (d.negative ? '-' : '') + d.integer + (tail ? (lang === 'it' ? ',' : '.') + tail : '');
}

const FRACTION = /^([+-])? ?(?:(\d+) )?(\d+) ?\/ ?(\d+)$/;
const DECIMAL = /^([+-])? ?(\d*)(?:([.,])(\d*)(?:\((\d+)\))?)?$/;

/**
 * Accetta interi, frazioni («3/4»), numeri misti («1 3/4»), decimali con virgola o punto («0,75») e periodici
 * («0,1(6)»). I separatori delle migliaia non sono ammessi.
 */
export function parseFraction(input: string): ParseResult {
  if (input.length > MAX_INPUT) return { ok: false, error: 'tooLong' };
  const text = input.replace(/[−–]/g, '-').replace(/\s+/g, ' ').trim();
  if (text === '') return { ok: false, error: 'empty' };
  const sign = (s: string | undefined, v: bigint): bigint => (s === '-' ? -v : v);

  const f = FRACTION.exec(text);
  if (f) {
    const [, s, whole, num, den] = f;
    const d = BigInt(den);
    if (d === 0n) return { ok: false, error: 'zeroDen' };
    const raw = { n: sign(s, BigInt(whole ?? 0) * d + BigInt(num)), d };
    return { ok: true, form: whole === undefined ? 'fraction' : 'mixed', raw, value: frac(raw.n, raw.d), text };
  }

  const m = DECIMAL.exec(text);
  if (!m) return { ok: false, error: 'syntax' };
  const [, s, int, , fixed = '', repeat = ''] = m;
  if (int === '' && fixed === '' && repeat === '') return { ok: false, error: 'syntax' };
  const scale = 10n ** BigInt(fixed.length);
  const head = BigInt((int + fixed) || '0');
  let raw: Frac;
  let form: InputForm;
  if (repeat) {
    const all = BigInt(int + fixed + repeat);
    raw = { n: sign(s, all - head), d: scale * (10n ** BigInt(repeat.length) - 1n) };
    form = 'periodic';
  } else {
    raw = { n: sign(s, head), d: scale };
    form = fixed ? 'decimal' : 'integer';
  }
  return { ok: true, form, raw, value: frac(raw.n, raw.d), text };
}

const rawText = (f: Frac): string => `${f.n}/${f.d}`;
const paren = (n: bigint): string => (n < 0n ? `(${n})` : `${n}`);
const parenFrac = (f: Frac): string => (f.n < 0n ? `(${formatFrac(f)})` : formatFrac(f));

/** Passaggi da quanto è scritto alla frazione ridotta. */
export function readingSteps(p: Parsed): Step[] {
  const steps: Step[] = [];
  if (p.form === 'mixed' || p.form === 'decimal') steps.push({ key: 'convert', math: `${p.text} = ${rawText(p.raw)}` });
  if (p.form === 'periodic') steps.push({ key: 'periodic', math: `${p.text} = ${rawText(p.raw)}` });
  if (p.raw.d !== p.value.d) steps.push(simplifyStep(p.raw, p.value));
  return steps;
}

function simplifyStep(raw: Frac, value: Frac): Step {
  const g = raw.d / value.d;
  return { key: 'simplify', math: `${rawText(raw)} = (${paren(raw.n)} ÷ ${g})/(${raw.d} ÷ ${g}) = ${formatFrac(value)}` };
}

export type OperationResult = { ok: true; value: Frac; steps: Step[] } | { ok: false; error: 'divZero' };

export function operate(a: Parsed, op: Op, b: Parsed): OperationResult {
  const x = a.value;
  const y = b.value;
  if (op === 'div' && y.n === 0n) return { ok: false, error: 'divZero' };
  const steps = [...readingSteps(a), ...readingSteps(b)];
  let raw: Frac;
  if (op === 'add' || op === 'sub') {
    const den = (x.d / gcd(x.d, y.d)) * y.d;
    const xn = x.n * (den / x.d);
    const yn = y.n * (den / y.d);
    const sym = op === 'add' ? '+' : '−';
    if (x.d !== y.d) steps.push({ key: 'common', math: `${formatFrac(x)} = ${xn}/${den};  ${formatFrac(y)} = ${yn}/${den}` });
    raw = { n: op === 'add' ? xn + yn : xn - yn, d: den };
    steps.push({ key: op, math: `${xn}/${den} ${sym} ${paren(yn)}/${den} = (${xn} ${sym} ${paren(yn)})/${den} = ${rawText(raw)}` });
  } else if (op === 'mul') {
    raw = { n: x.n * y.n, d: x.d * y.d };
    steps.push({ key: 'mul', math: `${parenFrac(x)} × ${parenFrac(y)} = (${x.n} × ${paren(y.n)})/(${x.d} × ${y.d}) = ${rawText(raw)}` });
  } else {
    const inv = frac(y.d, y.n);
    raw = { n: x.n * inv.n, d: x.d * inv.d };
    steps.push({ key: 'div', math: `${parenFrac(x)} ÷ ${parenFrac(y)} = ${parenFrac(x)} × ${parenFrac(inv)} = ${rawText(raw)}` });
  }
  const value = frac(raw.n, raw.d);
  if (value.d !== raw.d) steps.push(simplifyStep(raw, value));
  return { ok: true, value, steps };
}
