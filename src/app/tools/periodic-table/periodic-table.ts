// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
//
// Tavola periodica: posizione, blocco, categoria e configurazione elettronica si ricavano dal numero atomico;
// il resto sta in elements.ts.
import { ROWS } from './elements';

export type Block = 's' | 'p' | 'd' | 'f';
export type Category =
  | 'alkali' | 'alkaline' | 'transition' | 'post' | 'metalloid' | 'nonmetal' | 'halogen' | 'noble' | 'lanthanoid' | 'actinoid';

export const CATEGORY_IDS: readonly Category[] = [
  'alkali', 'alkaline', 'transition', 'post', 'metalloid', 'nonmetal', 'halogen', 'noble', 'lanthanoid', 'actinoid',
];
export const BLOCKS: readonly Block[] = ['s', 'p', 'd', 'f'];

export interface Element {
  z: number;
  symbol: string;
  it: string;
  en: string;
  /** Massa atomica (o numero di massa dell'isotopo più longevo se `radioactive`). */
  mass: number;
  massText: string;
  radioactive: boolean;
  /** null per La–Yb e Ac–No, che stanno nel blocco f senza numero di gruppo. */
  group: number | null;
  period: number;
  block: Block;
  category: Category;
  config: string;
  electronegativity: number | null;
  /** Anno della scoperta, 'ancient' oppure null se non indicato. */
  year: number | 'ancient' | null;
  discoverer: string;
}

const PERIOD_END = [2, 10, 18, 36, 54, 86, 118];
const NOBLE = [2, 10, 18, 36, 54, 86];
const NOBLE_SYMBOL: Record<number, string> = { 2: 'He', 10: 'Ne', 18: 'Ar', 36: 'Kr', 54: 'Xe', 86: 'Rn' };
/** Ordine di riempimento (regola di Madelung). */
const ORBITALS = ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p', '5s', '4d', '5p', '6s', '4f', '5d', '6p', '7s', '5f', '6d', '7p'];
const CAPACITY: Record<string, number> = { s: 2, p: 6, d: 10, f: 14 };
/** Stati fondamentali che non seguono la regola: elettroni da spostare rispetto al riempimento ordinario. */
const EXCEPTIONS: Record<number, Record<string, number>> = {
  24: { '3d': 5, '4s': 1 },
  29: { '3d': 10, '4s': 1 },
  41: { '4d': 4, '5s': 1 },
  42: { '4d': 5, '5s': 1 },
  44: { '4d': 7, '5s': 1 },
  45: { '4d': 8, '5s': 1 },
  46: { '4d': 10, '5s': 0 },
  47: { '4d': 10, '5s': 1 },
  57: { '4f': 0, '5d': 1 },
  58: { '4f': 1, '5d': 1 },
  64: { '4f': 7, '5d': 1 },
  78: { '5d': 9, '6s': 1 },
  79: { '5d': 10, '6s': 1 },
  89: { '5f': 0, '6d': 1 },
  90: { '5f': 0, '6d': 2 },
  91: { '5f': 2, '6d': 1 },
  92: { '5f': 3, '6d': 1 },
  93: { '5f': 4, '6d': 1 },
  96: { '5f': 7, '6d': 1 },
  103: { '6d': 0, '7p': 1 },
};

/** Occupazione dei sottolivelli dello stato fondamentale. */
export function occupation(z: number): Map<string, number> {
  const out = new Map<string, number>();
  let left = z;
  for (const o of ORBITALS) {
    if (left <= 0) break;
    const n = Math.min(left, CAPACITY[o[1]]);
    out.set(o, n);
    left -= n;
  }
  for (const [o, n] of Object.entries(EXCEPTIONS[z] ?? {})) {
    if (n === 0) out.delete(o);
    else out.set(o, n);
  }
  return out;
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const superscript = (n: number) => [...String(n)].map((d) => SUP[Number(d)]).join('');
const L = 'spdf';

/** Configurazione con il nocciolo del gas nobile: «[Ar] 3d⁵ 4s¹». */
export function configuration(z: number): string {
  const core = [...NOBLE].reverse().find((n) => n < z);
  const inner = core ? occupation(core) : new Map<string, number>();
  const outer = [...occupation(z)]
    .filter(([o]) => !inner.has(o))
    .sort(([a], [b]) => Number(a[0]) - Number(b[0]) || L.indexOf(a[1]) - L.indexOf(b[1]))
    .map(([o, n]) => o + superscript(n));
  return (core ? [`[${NOBLE_SYMBOL[core]}]`, ...outer] : outer).join(' ');
}

function periodOf(z: number): number {
  return PERIOD_END.findIndex((end) => z <= end) + 1;
}

function groupOf(z: number, period: number): number | null {
  const pos = z - (PERIOD_END[period - 2] ?? 0);
  if (period === 1) return z === 1 ? 1 : 18;
  if (period <= 3) return pos <= 2 ? pos : pos + 10;
  if (period <= 5) return pos;
  if (pos <= 2) return pos;
  // 14 elementi del blocco f, poi da Lu/Lr (gruppo 3) in avanti
  return pos <= 16 ? null : pos - 14;
}

function blockOf(z: number, group: number | null): Block {
  if (group === null) return 'f';
  if (z === 2 || group <= 2) return 's';
  return group <= 12 ? 'd' : 'p';
}

const METALLOIDS = [5, 14, 32, 33, 51, 52];
const NONMETALS = [1, 6, 7, 8, 15, 16, 34];

function categoryOf(z: number, group: number | null): Category {
  if (z >= 57 && z <= 71) return 'lanthanoid';
  if (z >= 89 && z <= 103) return 'actinoid';
  if (NONMETALS.includes(z)) return 'nonmetal';
  if (METALLOIDS.includes(z)) return 'metalloid';
  if (group === 1) return 'alkali';
  if (group === 2) return 'alkaline';
  if (group === 17) return 'halogen';
  if (group === 18) return 'noble';
  if (group !== null && group <= 12) return 'transition';
  return 'post';
}

export const ELEMENTS: readonly Element[] = ROWS.map((row, i) => {
  const [symbol, it, en, massText, chi, year, discoverer] = row.split('|');
  const z = i + 1;
  const period = periodOf(z);
  const group = groupOf(z, period);
  return {
    z,
    symbol,
    it,
    en,
    massText,
    mass: Number(massText.replace(/[[\]]/g, '')),
    radioactive: massText.startsWith('['),
    group,
    period,
    block: blockOf(z, group),
    category: categoryOf(z, group),
    config: configuration(z),
    electronegativity: chi ? Number(chi) : null,
    year: year === 'ant' ? 'ancient' : year ? Number(year) : null,
    discoverer,
  };
});

export const BY_SYMBOL: ReadonlyMap<string, Element> = new Map(ELEMENTS.map((e) => [e.symbol, e]));

/** Posizione nella griglia a 18 colonne; il blocco f sta nelle righe 9 e 10, colonne 4-17. */
export function position(e: Element): { row: number; col: number } {
  if (e.group !== null) return { row: e.period, col: e.group };
  const first = e.period === 6 ? 57 : 89;
  return { row: e.period + 3, col: 4 + (e.z - first) };
}

export type Direction = 'left' | 'right' | 'up' | 'down';

const AT = new Map(ELEMENTS.map((e) => [`${position(e).row}:${position(e).col}`, e]));

/** Elemento raggiunto con le frecce: il primo esistente nella direzione, altrimenti si resta fermi. */
export function neighbor(z: number, dir: Direction): number {
  const e = ELEMENTS[z - 1];
  let { row, col } = position(e);
  for (;;) {
    if (dir === 'left') col--;
    else if (dir === 'right') col++;
    else if (dir === 'up') row--;
    else row++;
    if (row < 1 || row > 10 || col < 1 || col > 18) return z;
    const next = AT.get(`${row}:${col}`);
    if (next) return next.z;
  }
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export interface Filter {
  query: string;
  block: Block | '';
  category: Category | '';
}

/** Elementi che soddisfano ricerca (numero, simbolo o nome in una delle due lingue) e filtri. */
export function search(f: Filter): Element[] {
  const q = fold(f.query);
  let list = ELEMENTS.filter((e) => (!f.block || e.block === f.block) && (!f.category || e.category === f.category));
  if (!q) return [...list];
  if (/^\d+$/.test(q)) return list.filter((e) => e.z === Number(q));
  const exact = list.find((e) => e.symbol.toLowerCase() === q);
  list = list.filter((e) => e === exact || fold(e.it).startsWith(q) || fold(e.en).startsWith(q));
  return exact ? [exact, ...list.filter((e) => e !== exact)] : [...list];
}
