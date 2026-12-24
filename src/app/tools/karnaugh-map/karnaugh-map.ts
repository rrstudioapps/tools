// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura delle mappe di Karnaugh (2-5 variabili): disposizione in codice Gray e minimizzazione esatta.
// La prima variabile è il bit più significativo del mintermine (come nello strumento delle tavole di verità).
import { parse, primeImplicants, truthValues, variables, type Implicant } from '../truth-table/truth-table';

export const MIN_VARS = 2;
export const MAX_VARS = 5;
export const DEFAULT_NAMES = ['A', 'B', 'C', 'D', 'E'];

/** 0 = falso, 1 = vero, x = indifferente. */
export type Value = '0' | '1' | 'x';

export const emptyCells = (n: number): Value[] => new Array<Value>(1 << n).fill('0');
export const nextValue = (v: Value): Value => (v === '0' ? '1' : v === '1' ? 'x' : '0');

export const gray = (bits: number): number[] => Array.from({ length: 1 << bits }, (_, i) => i ^ (i >> 1));
export const binary = (value: number, bits: number): string => (bits === 0 ? '' : value.toString(2).padStart(bits, '0'));

export interface KMap {
  /** Valore della variabile in più (solo con 5 variabili: due mappe affiancate), altrimenti null. */
  plane: number | null;
  rows: { code: string; cells: number[] }[];
}
export interface Layout {
  rowVars: string[];
  colVars: string[];
  planeVar: string | null;
  colCodes: string[];
  maps: KMap[];
}

export function layout(names: readonly string[]): Layout {
  const n = names.length;
  const planeBits = n === 5 ? 1 : 0;
  const rowBits = Math.floor((n - planeBits) / 2);
  const colBits = n - planeBits - rowBits;
  const cols = gray(colBits);
  return {
    planeVar: planeBits ? names[0] : null,
    rowVars: names.slice(planeBits, planeBits + rowBits),
    colVars: names.slice(planeBits + rowBits),
    colCodes: cols.map((c) => binary(c, colBits)),
    maps: Array.from({ length: 1 << planeBits }, (_, plane) => ({
      plane: planeBits ? plane : null,
      rows: gray(rowBits).map((r) => ({
        code: binary(r, rowBits),
        cells: cols.map((c) => (plane << (rowBits + colBits)) | (r << colBits) | c),
      })),
    })),
  };
}

export const covers = (p: Implicant, m: number): boolean => (m & ~p.mask) === p.value;

const literalCount = (p: Implicant, n: number): number => {
  let free = 0;
  for (let bit = 0; bit < n; bit++) if (p.mask & (1 << bit)) free++;
  return n - free;
};

/**
 * Copertura minima dei mintermini `on` potendo usare anche gli indifferenti `dc`: meno termini possibile e, a parità,
 * meno letterali. Ricerca esaustiva con limiti sugli implicanti primi (Quine-McCluskey).
 */
export function minimizeWithDontCares(on: readonly number[], dc: readonly number[], n: number): Implicant[] {
  const primes = primeImplicants([...on, ...dc], n).filter((p) => on.some((m) => covers(p, m)));
  const cost = primes.map((p) => 1000 + literalCount(p, n));
  const covering = new Map(on.map((m) => [m, primes.map((_, i) => i).filter((i) => covers(primes[i], m))]));
  let best: number[] = [];
  let bestCost = Infinity;
  const search = (uncovered: number[], chosen: number[], total: number): void => {
    if (uncovered.length === 0) {
      if (total < bestCost) {
        bestCost = total;
        best = [...chosen];
      }
      return;
    }
    const sorted = [...uncovered].sort((a, b) => covering.get(a)!.length - covering.get(b)!.length);
    // limite inferiore: mintermini senza implicanti in comune richiedono termini distinti
    const taken = new Set<number>();
    let bound = 0;
    for (const m of sorted) {
      const list = covering.get(m)!;
      if (list.some((i) => taken.has(i))) continue;
      list.forEach((i) => taken.add(i));
      bound += Math.min(...list.map((i) => cost[i]));
    }
    if (total + bound >= bestCost) return;
    // prima gli implicanti che coprono di più: si trova presto un buon limite
    const gain = (i: number): number => uncovered.filter((m) => covers(primes[i], m)).length;
    for (const i of [...covering.get(sorted[0])!].sort((a, b) => gain(b) - gain(a))) {
      chosen.push(i);
      search(uncovered.filter((m) => !covers(primes[i], m)), chosen, total + cost[i]);
      chosen.pop();
    }
  };
  search([...on], [], 0);
  const fixed = (p: Implicant): number => ~p.mask & ((1 << n) - 1);
  return best.map((i) => primes[i]).sort((a, b) => fixed(b) - fixed(a) || b.value - a.value);
}

export const indices = (cells: readonly Value[], wanted: Value): number[] => cells.flatMap((v, i) => (v === wanted ? [i] : []));

export interface Solution {
  /** Gruppi di 1 (somma di prodotti). */
  sop: Implicant[];
  /** Gruppi di 0 (prodotto di somme). */
  pos: Implicant[];
}

export function solve(cells: readonly Value[], n: number): Solution {
  const dc = indices(cells, 'x');
  return { sop: minimizeWithDontCares(indices(cells, '1'), dc, n), pos: minimizeWithDontCares(indices(cells, '0'), dc, n) };
}

/** Caselle di un gruppo. */
export const groupCells = (p: Implicant, n: number): number[] => Array.from({ length: 1 << n }, (_, m) => m).filter((m) => covers(p, m));

export type InputErrorCode = 'number' | 'range' | 'overlap' | 'names' | 'vars';
export class InputError extends Error {
  constructor(
    readonly code: InputErrorCode,
    readonly detail = '',
  ) {
    super(code);
  }
}

/** Elenco di mintermini: numeri separati da virgole o spazi, con intervalli come 4-7. */
export function parseTerms(text: string, n: number): number[] {
  const out = new Set<number>();
  const max = (1 << n) - 1;
  for (const piece of text.replace(/\s*-\s*/g, '-').split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(piece);
    if (!m) throw new InputError('number', piece.slice(0, 20));
    const from = Number(m[1]);
    const to = Number(m[2] ?? m[1]);
    if (from > max || to > max || to < from) throw new InputError('range', piece);
    for (let i = from; i <= to; i++) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}

export function cellsFromTerms(minterms: string, dontCares: string, n: number): Value[] {
  const cells = emptyCells(n);
  const on = parseTerms(minterms, n);
  for (const m of on) cells[m] = '1';
  for (const m of parseTerms(dontCares, n)) {
    if (cells[m] === '1') throw new InputError('overlap', String(m));
    cells[m] = 'x';
  }
  return cells;
}

export function parseNames(text: string, n: number): string[] {
  const names = text.split(/[\s,;]+/).filter(Boolean);
  if (names.length !== n || new Set(names).size !== n || !names.every((v) => /^\p{L}[\p{L}\p{N}_]{0,5}$/u.test(v))) {
    throw new InputError('names', String(n));
  }
  return names;
}

/** Caselle da un'espressione booleana; con una sola variabile (o nessuna) se ne aggiungono fino a due. */
export function cellsFromExpression(src: string): { names: string[]; cells: Value[] } {
  const node = parse(src);
  const names = variables(node);
  if (names.length > MAX_VARS) throw new InputError('vars', String(names.length));
  for (const extra of DEFAULT_NAMES) {
    if (names.length >= MIN_VARS) break;
    if (!names.includes(extra)) names.push(extra);
  }
  return { names, cells: truthValues(node, names).map((v) => (v ? '1' : '0')) };
}

export const cellsToText = (cells: readonly Value[]): string => cells.join('');

export function cellsFromText(text: string): Value[] | null {
  const n = Math.log2(text.length);
  return Number.isInteger(n) && n >= MIN_VARS && n <= MAX_VARS && /^[01x]+$/.test(text) ? ([...text] as Value[]) : null;
}
