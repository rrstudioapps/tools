// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Proporzioni, regola del tre (diretta, inversa, composta) e riparto proporzionale: logica pura.
import { parseDecimal } from '../../shared/decimal';

export type Lang = 'it' | 'en';
export type PrpError = 'number' | 'missing' | 'oneEmpty' | 'zero' | 'positive' | 'total' | 'rows' | 'tooMany';
export type Result<T> = { ok: true; value: T } | { ok: false; error: PrpError; line?: number };

export const MAX_FACTORS = 8;
export const MAX_SHARES = 100;
const MAX_ABS = 1e12;

const fail = (error: PrpError, line?: number): { ok: false; error: PrpError; line?: number } => ({ ok: false, error, line });

function num(text: string, lang: Lang): number | null {
  const n = parseDecimal(text, lang);
  return n !== null && Math.abs(n) <= MAX_ABS ? n : null;
}

export type Term = 'a' | 'b' | 'c' | 'd';
export const TERMS: readonly Term[] = ['a', 'b', 'c', 'd'];

/** a : b = c : d, con esattamente un termine vuoto. */
export function solveProportion(input: Record<Term, string>, lang: Lang): Result<{ unknown: Term; x: number; values: Record<Term, number> }> {
  const empty = TERMS.filter((t) => input[t].trim() === '');
  if (empty.length !== 1) return fail('oneEmpty');
  const unknown = empty[0];
  const v: Record<Term, number> = { a: 0, b: 0, c: 0, d: 0 };
  for (const t of TERMS) {
    if (t === unknown) continue;
    const n = num(input[t], lang);
    if (n === null) return fail('number');
    v[t] = n;
  }
  // i conseguenti (b, d) sono divisori dei due rapporti
  if ((unknown !== 'b' && v.b === 0) || (unknown !== 'd' && v.d === 0)) return fail('zero');
  const [top, bottom] = {
    a: [v.b * v.c, v.d],
    b: [v.a * v.d, v.c],
    c: [v.a * v.d, v.b],
    d: [v.b * v.c, v.a],
  }[unknown];
  if (bottom === 0) return fail('zero');
  const x = top / bottom;
  if (!Number.isFinite(x)) return fail('number');
  if ((unknown === 'b' || unknown === 'd') && x === 0) return fail('zero');
  v[unknown] = x;
  return { ok: true, value: { unknown, x, values: v } };
}

/** Regola del tre: a1 sta a b1 come a2 sta a x (diretta) oppure a1·b1 = a2·x (inversa). */
export function ruleOfThree(a1: string, b1: string, a2: string, inverse: boolean, lang: Lang): Result<{ x: number; a1: number; b1: number; a2: number }> {
  if ([a1, b1, a2].some((t) => t.trim() === '')) return fail('missing');
  const x1 = num(a1, lang);
  const y1 = num(b1, lang);
  const x2 = num(a2, lang);
  if (x1 === null || y1 === null || x2 === null) return fail('number');
  const divisor = inverse ? x2 : x1;
  if (divisor === 0) return fail('zero');
  const x = (y1 * (inverse ? x1 : x2)) / divisor;
  return Number.isFinite(x) ? { ok: true, value: { x, a1: x1, b1: y1, a2: x2 } } : fail('number');
}

export interface Factor {
  name: string;
  from: string;
  to: string;
  inverse: boolean;
}

/** Regola del tre composta: x = x0 · Π (nuovo/vecchio), capovolto per le grandezze inversamente proporzionali. */
export function compoundRule(base: string, factors: readonly Factor[], lang: Lang): Result<{ x: number; base: number; ratios: [number, number][] }> {
  if (factors.length === 0) return fail('missing');
  if (factors.length > MAX_FACTORS) return fail('tooMany');
  if (base.trim() === '') return fail('missing');
  const x0 = num(base, lang);
  if (x0 === null) return fail('number');
  let x = x0;
  const ratios: [number, number][] = [];
  for (const [i, f] of factors.entries()) {
    if (f.from.trim() === '' || f.to.trim() === '') return fail('missing', i + 1);
    const from = num(f.from, lang);
    const to = num(f.to, lang);
    if (from === null || to === null) return fail('number', i + 1);
    if (from <= 0 || to <= 0) return fail('positive', i + 1);
    const ratio: [number, number] = f.inverse ? [from, to] : [to, from];
    ratios.push(ratio);
    x = (x * ratio[0]) / ratio[1];
  }
  return Number.isFinite(x) ? { ok: true, value: { x, base: x0, ratios } } : fail('number');
}

export interface ShareRow {
  name: string;
  weight: number;
  /** Importo assegnato, in centesimi. */
  cents: number;
  /** Quota sul totale, fra 0 e 1. */
  fraction: number;
}

const WEIGHT_SCALE = 1_000_000;

/** Una riga «nome quota»: la quota è l'ultima parola; il nome può mancare. */
function parseWeightLine(line: string, lang: Lang): { name: string; weight: number } | null {
  const m = /^(?:(.*?)[\s;:=]+)?([^\s;:=]+)$/.exec(line.trim());
  if (!m) return null;
  const weight = parseDecimal(m[2], lang);
  if (weight === null) return null;
  return { name: (m[1] ?? '').trim(), weight };
}

/**
 * Riparto di un totale in proporzione (diretta o inversa) alle quote, in centesimi interi: i centesimi avanzati
 * vanno ai resti più grandi, così la somma delle parti è sempre uguale al totale.
 */
export function splitProportionally(total: string, list: string, inverse: boolean, lang: Lang): Result<{ rows: ShareRow[]; totalCents: number }> {
  if (total.trim() === '') return fail('missing');
  const t = num(total, lang);
  if (t === null) return fail('number');
  const totalCents = Math.round(t * 100);
  if (t < 0 || Math.abs(t * 100 - totalCents) > Math.max(1e-6, t * 100 * Number.EPSILON * 4)) return fail('total');
  const lines = list.split(/\r?\n/).map((text, i) => ({ text: text.trim(), line: i + 1 })).filter((l) => l.text !== '');
  if (lines.length === 0) return fail('rows');
  if (lines.length > MAX_SHARES) return fail('tooMany');
  const entries: { name: string; scaled: bigint }[] = [];
  for (const l of lines) {
    const e = parseWeightLine(l.text, lang);
    if (!e) return fail('rows', l.line);
    const scaled = Math.round(e.weight * WEIGHT_SCALE);
    if (e.weight > MAX_ABS / WEIGHT_SCALE || scaled <= 0) return fail('positive', l.line);
    entries.push({ name: e.name, scaled: BigInt(scaled) });
  }
  // inversa: proporzionale a 1/quota, resa intera moltiplicando per il prodotto di tutte le quote
  const product = inverse ? entries.reduce((p, e) => p * e.scaled, 1n) : 1n;
  const keys = entries.map((e) => (inverse ? product / e.scaled : e.scaled));
  const sum = keys.reduce((s, k) => s + k, 0n);
  const amount = BigInt(totalCents);
  const cents = keys.map((k) => (amount * k) / sum);
  let left = Number(amount - cents.reduce((s, c) => s + c, 0n));
  const rest = keys.map((k, i) => ({ i, r: (amount * k) % sum })).sort((x, y) => (x.r === y.r ? x.i - y.i : x.r > y.r ? -1 : 1));
  for (const { i } of rest) {
    if (left <= 0) break;
    cents[i] += 1n;
    left--;
  }
  const PRECISION = 1_000_000_000n;
  return {
    ok: true,
    value: {
      totalCents,
      rows: entries.map((e, i) => ({
        name: e.name,
        weight: Number(e.scaled) / WEIGHT_SCALE,
        cents: Number(cents[i]),
        fraction: Number((keys[i] * PRECISION) / sum) / Number(PRECISION),
      })),
    },
  };
}
