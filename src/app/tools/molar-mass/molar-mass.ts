// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
//
// Massa molare da formula: parentesi annidate, idrati, cariche, pedici e apici Unicode; formula empirica dalle
// percentuali. Le masse atomiche sono quelle della tavola periodica.
import { BY_SYMBOL, type Element } from '../periodic-table/periodic-table';

/** Numero di Avogadro (valore esatto SI). */
export const AVOGADRO = 6.02214076e23;
export const MAX_FORMULA = 200;
const MAX_DEPTH = 20;
const MAX_COUNT = 1_000_000;

export type ErrorCode =
  | 'empty' | 'long' | 'char' | 'element' | 'case' | 'paren' | 'emptyGroup' | 'count' | 'charge' | 'percent' | 'ratio';

export class FormulaError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly detail = '',
  ) {
    super(code);
  }
}

export interface Parsed {
  /** Atomi per simbolo, nell'ordine in cui compaiono. */
  atoms: Map<string, number>;
  /** Carica in unità elementari, 0 se neutro. */
  charge: number;
}

const SUB = '₀₁₂₃₄₅₆₇₈₉';
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const DOTS = /[·•∙⋅*]/;
const CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/** Toglie la carica in coda (scritta con ^, con apici o con il solo segno) e la restituisce. */
function splitCharge(s: string): { body: string; charge: number } {
  const sign = (c: string) => (c === '+' || c === '⁺' ? 1 : -1);
  const make = (body: string, digits: string, c: string) => {
    const n = digits === '' ? 1 : Number(digits);
    if (!body || n < 1 || n > 99) throw new FormulaError('charge');
    return { body, charge: sign(c) * n };
  };
  let m = /^(.*?)\^(\d*)([+-])$/.exec(s);
  if (m) return make(m[1], m[2], m[3]);
  m = /^(.*?)\^([+-])(\d*)$/.exec(s);
  if (m) return make(m[1], m[3], m[2]);
  m = /^(.*?)([⁰¹²³⁴⁵⁶⁷⁸⁹]*)([⁺⁻])$/.exec(s);
  if (m) return make(m[1], [...m[2]].map((d) => SUP.indexOf(d)).join(''), m[3]);
  m = /^(.*[^\d+-])(\d*)([+-])$/.exec(s);
  if (!m) return { body: s, charge: 0 };
  const [, head, digits, c] = m;
  if (digits === '') return make(head, '', c);
  // «Fe3+» e «[Cu(NH3)4]2+»: le cifre sono la carica. «NH4+», «NO3-»: sono un pedice e la carica è 1.
  if (/^[A-Z][a-z]?$/.test(head) || /[\]}]$/.test(head)) return make(head, digits, c);
  // «SO42-»: non si può sapere dove finisce il pedice
  if (digits.length > 1 && /[A-Za-z)]$/.test(head)) throw new FormulaError('charge', s);
  return make(head + digits, '', c);
}

function add(into: Map<string, number>, from: Map<string, number>, times: number): void {
  for (const [k, v] of from) {
    const n = (into.get(k) ?? 0) + v * times;
    if (n > MAX_COUNT) throw new FormulaError('count');
    into.set(k, n);
  }
}

/** Gruppo di una formula senza coefficiente iniziale né idrati. */
function parseGroup(s: string): Map<string, number> {
  let i = 0;
  const number = () => {
    const m = /^\d+/.exec(s.slice(i));
    if (!m) return 1;
    i += m[0].length;
    const n = Number(m[0]);
    if (n < 1 || n > MAX_COUNT) throw new FormulaError('count');
    return n;
  };
  const group = (close: string, depth: number): Map<string, number> => {
    const out = new Map<string, number>();
    while (i < s.length) {
      const c = s[i];
      if (c in CLOSE) {
        if (depth >= MAX_DEPTH) throw new FormulaError('paren');
        i++;
        const inner = group(CLOSE[c], depth + 1);
        add(out, inner, number());
      } else if (c === ')' || c === ']' || c === '}') {
        if (c !== close) throw new FormulaError('paren');
        i++;
        if (out.size === 0) throw new FormulaError('emptyGroup');
        return out;
      } else if (/[A-Z]/.test(c)) {
        const two = /[a-z]/.test(s[i + 1] ?? '') ? s.slice(i, i + 2) : '';
        const symbol = two || c;
        if (!BY_SYMBOL.has(symbol)) throw new FormulaError('element', symbol);
        i += symbol.length;
        add(out, new Map([[symbol, 1]]), number());
      } else if (/[a-z]/.test(c)) {
        throw new FormulaError('case', s.slice(i, i + 2));
      } else {
        throw new FormulaError('char', c);
      }
    }
    if (close) throw new FormulaError('paren');
    return out;
  };
  const out = group('', 0);
  if (out.size === 0) throw new FormulaError('empty');
  return out;
}

export function parseFormula(input: string): Parsed {
  if (input.length > MAX_FORMULA) throw new FormulaError('long');
  let s = input
    .replace(/[₀-₉]/g, (d) => String(SUB.indexOf(d)))
    .replace(/[−–]/g, '-')
    .replace(/\s+/g, '')
    // stato fisico in coda
    .replace(/\((s|l|g|aq)\)$/, '');
  if (!s) throw new FormulaError('empty');
  const { body, charge } = splitCharge(s);
  s = body;
  const atoms = new Map<string, number>();
  for (const part of s.split(DOTS)) {
    // il coefficiente può essere decimale (0,5H2O); dopo di esso il punto separa un idrato (CuSO4.5H2O)
    let rest = part;
    let first = true;
    while (first || rest !== '') {
      const m = first ? /^(\d+(?:[.,]\d+)?)?(.*)$/.exec(rest)! : /^(\d*)(.*)$/.exec(rest)!;
      const k = m[1] ? Number(m[1].replace(',', '.')) : 1;
      if (!(k > 0) || k > MAX_COUNT) throw new FormulaError('count');
      const dot = m[2].indexOf('.');
      const piece = dot < 0 ? m[2] : m[2].slice(0, dot);
      rest = dot < 0 ? '' : m[2].slice(dot + 1);
      if (!piece || (dot >= 0 && !rest)) throw new FormulaError('empty');
      add(atoms, parseGroup(piece), k);
      first = false;
    }
  }
  return { atoms, charge };
}

export interface Part {
  element: Element;
  count: number;
  mass: number;
  percent: number;
}

export interface Molar {
  parts: Part[];
  /** g/mol (la massa degli elettroni di uno ione è trascurata). */
  mass: number;
  charge: number;
  /** Formula secondo il sistema di Hill. */
  hill: string;
  /** Simboli degli elementi la cui massa è un numero di massa. */
  radioactive: string[];
}

export function hill(atoms: ReadonlyMap<string, number>): string {
  const carbon = atoms.has('C');
  const rank = (s: string) => (carbon && s === 'C' ? '0' : carbon && s === 'H' ? '1' : '2' + s);
  return [...atoms]
    .sort(([a], [b]) => (rank(a) < rank(b) ? -1 : 1))
    .map(([s, n]) => s + (n === 1 ? '' : String(Math.round(n * 1000) / 1000).replace(/\d/g, (d) => SUB[Number(d)])))
    .join('');
}

export function molarMass(input: string): Molar {
  const { atoms, charge } = parseFormula(input);
  const parts = [...atoms].map(([symbol, count]) => {
    const element = BY_SYMBOL.get(symbol)!;
    return { element, count, mass: element.mass * count, percent: 0 };
  });
  const mass = parts.reduce((sum, p) => sum + p.mass, 0);
  for (const p of parts) p.percent = (p.mass / mass) * 100;
  return { parts, mass, charge, hill: hill(atoms), radioactive: parts.filter((p) => p.element.radioactive).map((p) => p.element.symbol) };
}

export type Quantity = 'grams' | 'moles' | 'particles';

/** Grammi, moli e particelle a partire da una delle tre grandezze. */
export function convert(value: number, from: Quantity, mass: number): Record<Quantity, number> {
  const moles = from === 'grams' ? value / mass : from === 'moles' ? value : value / AVOGADRO;
  return { grams: moles * mass, moles, particles: moles * AVOGADRO };
}

export interface Empirical {
  formula: string;
  mass: number;
  /** Somma delle percentuali scritte. */
  total: number;
  /** Formula molecolare, se è stata data la massa molare del composto. */
  molecular: { formula: string; factor: number } | null;
}

/** Righe «simbolo percentuale» (separatori: spazio, due punti, uguale, tabulazione). */
export function parsePercents(text: string): [string, number][] {
  const out = new Map<string, number>();
  for (const line of text.split(/\r?\n|;/)) {
    if (!line.trim()) continue;
    const m = /^\s*([A-Za-z]{1,2})\s*[:=\s]\s*(\d+(?:[.,]\d+)?)\s*%?\s*$/.exec(line);
    if (!m) throw new FormulaError('percent', line.trim().slice(0, 30));
    if (!BY_SYMBOL.has(m[1])) throw new FormulaError('element', m[1]);
    const value = Number(m[2].replace(',', '.'));
    if (out.has(m[1]) || !(value > 0) || value > 100) throw new FormulaError('percent', line.trim().slice(0, 30));
    out.set(m[1], value);
  }
  if (out.size === 0) throw new FormulaError('empty');
  return [...out];
}

const TOLERANCE = 0.1;
const MAX_MULTIPLIER = 8;

export function empirical(text: string, molar: number | null = null): Empirical {
  const list = parsePercents(text);
  const total = list.reduce((s, [, v]) => s + v, 0);
  const moles = list.map(([symbol, v]) => v / BY_SYMBOL.get(symbol)!.mass);
  const min = Math.min(...moles);
  const ratios = moles.map((m) => m / min);
  // primo moltiplicatore che porta tutti i rapporti vicino a un intero
  let atoms: Map<string, number> | null = null;
  for (let k = 1; k <= MAX_MULTIPLIER && !atoms; k++) {
    if (ratios.every((r) => Math.abs(r * k - Math.round(r * k)) <= TOLERANCE)) {
      atoms = new Map(list.map(([symbol], i) => [symbol, Math.round(ratios[i] * k)]));
    }
  }
  if (!atoms || [...atoms.values()].some((n) => n > MAX_COUNT)) throw new FormulaError('ratio');
  const mass = [...atoms].reduce((s, [symbol, n]) => s + BY_SYMBOL.get(symbol)!.mass * n, 0);
  let molecular: Empirical['molecular'] = null;
  if (molar !== null && molar > 0) {
    const factor = Math.round(molar / mass);
    if (factor >= 1 && factor <= MAX_COUNT && Math.abs(molar / mass - factor) <= TOLERANCE) {
      molecular = { factor, formula: hill(new Map([...atoms].map(([s, n]) => [s, n * factor]))) };
    }
  }
  return { formula: hill(atoms), mass, total, molecular };
}
