// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura della tabella pivot: lettura dei numeri, filtro, aggregazioni, totali, percentuali, ordinamento, CSV.
import { parseDecimal } from '../../shared/decimal';

export const MAX_TEXT = 2_000_000;
export const MAX_ROWS = 50_000;
export const MAX_ROW_KEYS = 5000;
export const MAX_COL_KEYS = 50;
export const MAX_FILTER_VALUES = 200;
export const SHOWN_ROWS = 500;
/** Le somme si fanno in milionesimi interi: niente errori di virgola mobile sugli importi. */
const SCALE = 1_000_000;

export const AGGS = ['sum', 'count', 'avg', 'min', 'max', 'distinct'] as const;
export const PERCENTS = ['none', 'total', 'row', 'col'] as const;
export const SORTS = ['label-asc', 'label-desc', 'value-desc', 'value-asc'] as const;
export const CONVENTIONS = ['auto', 'it', 'en'] as const;
export type Agg = (typeof AGGS)[number];
export type Percent = (typeof PERCENTS)[number];
export type Sort = (typeof SORTS)[number];
export type Convention = 'it' | 'en';

export interface Table {
  columns: string[];
  rows: string[][];
}

export type PivotErrorCode = 'empty' | 'rows' | 'rowkeys' | 'colkeys';
export class PivotError extends Error {
  constructor(readonly code: PivotErrorCode) {
    super(code);
  }
}

/** Righe lette dal CSV → tabella con nomi di colonna sempre presenti e distinti. */
export function toTable(matrix: readonly (readonly string[])[], header: boolean): Table {
  const width = matrix.reduce((w, r) => Math.max(w, r.length), 0);
  const rows = matrix.slice(header ? 1 : 0).map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? '').trim()));
  if (!width || !rows.length) throw new PivotError('empty');
  if (rows.length > MAX_ROWS) throw new PivotError('rows');
  const used = new Set<string>();
  const columns = Array.from({ length: width }, (_, i) => {
    const base = (header ? (matrix[0][i] ?? '').trim() : '') || `#${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base} (${n})`;
    used.add(name);
    return name;
  });
  return { columns, rows };
}

const stripCurrency = (s: string) => s.replace(/[€$£]/g, '');

/**
 * Convenzione dei numeri di un insieme di celle: contano solo i casi non ambigui
 * (tutti e due i separatori, separatore ripetuto, o seguito da un numero di cifre diverso da tre).
 */
export function detectConvention(values: Iterable<string>, fallback: Convention): Convention {
  let it = 0;
  let en = 0;
  for (const raw of values) {
    const v = stripCurrency(raw).replace(/[\s%']/g, '');
    if (!/^[+\-−]?[\d.,]+$/.test(v)) continue;
    const comma = v.lastIndexOf(',');
    const dot = v.lastIndexOf('.');
    let decimal: ',' | '.' | null = null;
    if (comma >= 0 && dot >= 0) decimal = comma > dot ? ',' : '.';
    else if (comma >= 0 || dot >= 0) {
      const sep = comma >= 0 ? ',' : '.';
      const parts = v.replace(/^[+\-−]/, '').split(sep);
      if (parts.length > 2) decimal = sep === ',' ? '.' : ',';
      else if (parts[1].length !== 3 || parts[0] === '0' || parts[0].length > 3) decimal = sep;
    }
    if (decimal === ',') it++;
    else if (decimal === '.') en++;
  }
  return it === en ? fallback : it > en ? 'it' : 'en';
}

/** Numero di una cella (con eventuale simbolo di valuta); null se vuota o non numerica. */
export function parseNumber(cell: string, convention: Convention): number | null {
  const n = parseDecimal(stripCurrency(cell), convention);
  return n !== null && Math.abs(n) <= 1e15 ? n : null;
}

/** Vero se la maggioranza delle celle non vuote è un numero. */
export function isNumericColumn(t: Table, col: number, convention: Convention): boolean {
  let filled = 0;
  let numeric = 0;
  for (let i = 0; i < t.rows.length && filled < 200; i++) {
    const v = t.rows[i][col];
    if (!v) continue;
    filled++;
    if (parseNumber(v, convention) !== null) numeric++;
  }
  return numeric * 2 > filled;
}

const collator = new Intl.Collator(['it', 'en'], { numeric: true, sensitivity: 'base' });
const compareKeys = (a: readonly string[], b: readonly string[]): number => {
  for (let i = 0; i < a.length; i++) {
    const c = collator.compare(a[i], b[i]) || (a[i] < b[i] ? -1 : a[i] > b[i] ? 1 : 0);
    if (c) return c;
  }
  return 0;
};

/** Valori distinti di una colonna, in ordine (per il filtro). */
export function distinctValues(t: Table, col: number): string[] {
  return [...new Set(t.rows.map((r) => r[col]))].sort((a, b) => compareKeys([a], [b]));
}

export interface PivotConfig {
  rows: number[];
  col: number | null;
  value: number | null;
  agg: Agg;
  filter: { field: number; excluded: ReadonlySet<string> } | null;
  sort: Sort;
  convention: Convention;
}

export interface PivotResult {
  rowKeys: string[][];
  colKeys: string[];
  cells: (number | null)[][];
  rowTotals: (number | null)[];
  colTotals: (number | null)[];
  grand: number | null;
  /** Righe dei dati entrate nel calcolo (dopo il filtro). */
  records: number;
  /** Celle non vuote scartate perché non numeriche. */
  ignored: number;
}

class Acc {
  count = 0;
  private numbers = 0;
  private sum = 0n;
  private min = Infinity;
  private max = -Infinity;
  private readonly set = new Set<string>();

  add(text: string, n: number | null, agg: Agg): void {
    if (agg === 'count') this.count++;
    else if (agg === 'distinct') this.set.add(text);
    else if (n !== null) {
      this.numbers++;
      this.sum += BigInt(Math.round(n * SCALE));
      this.min = Math.min(this.min, n);
      this.max = Math.max(this.max, n);
    }
  }

  result(agg: Agg): number | null {
    if (agg === 'count') return this.count;
    if (agg === 'distinct') return this.set.size;
    if (!this.numbers) return null;
    if (agg === 'min') return this.min;
    if (agg === 'max') return this.max;
    const total = Number(this.sum) / SCALE;
    return agg === 'sum' ? total : total / this.numbers;
  }
}

/**
 * Calcola la pivot. I totali di riga, di colonna e generale si calcolano sui dati di partenza
 * (la media totale non è la media delle medie, i distinti non si sommano).
 * Senza campo valore si può solo contare le righe.
 */
export function pivot(t: Table, cfg: PivotConfig): PivotResult {
  const agg: Agg = cfg.value === null ? 'count' : cfg.agg;
  const rows = new Map<string, { key: string[]; total: Acc; cells: Map<string, Acc> }>();
  const cols = new Map<string, Acc>();
  const grand = new Acc();
  let records = 0;
  let ignored = 0;
  for (const r of t.rows) {
    if (cfg.filter?.excluded.has(r[cfg.filter.field])) continue;
    records++;
    const key = cfg.rows.map((i) => r[i]);
    const id = JSON.stringify(key);
    let row = rows.get(id);
    if (!row) {
      if (rows.size >= MAX_ROW_KEYS) throw new PivotError('rowkeys');
      rows.set(id, (row = { key, total: new Acc(), cells: new Map() }));
    }
    let cell: Acc | undefined;
    let colTotal: Acc | undefined;
    if (cfg.col !== null) {
      const c = r[cfg.col];
      colTotal = cols.get(c);
      if (!colTotal) {
        if (cols.size >= MAX_COL_KEYS) throw new PivotError('colkeys');
        cols.set(c, (colTotal = new Acc()));
      }
      cell = row.cells.get(c);
      if (!cell) row.cells.set(c, (cell = new Acc()));
    }
    const text = cfg.value === null ? id : r[cfg.value];
    // le celle vuote non si contano (tranne quando si contano le righe)
    if (cfg.value !== null && text === '') continue;
    let n: number | null = null;
    if (cfg.value !== null && agg !== 'count' && agg !== 'distinct') {
      n = parseNumber(text, cfg.convention);
      if (n === null) {
        ignored++;
        continue;
      }
    }
    for (const acc of [grand, row.total, cell, colTotal]) acc?.add(text, n, agg);
  }
  const colKeys = [...cols.keys()].sort((a, b) => compareKeys([a], [b]));
  const list = [...rows.values()].map((row) => ({ ...row, value: row.total.result(agg) }));
  list.sort((a, b) => {
    if (cfg.sort === 'label-asc') return compareKeys(a.key, b.key);
    if (cfg.sort === 'label-desc') return compareKeys(b.key, a.key);
    // le righe senza valore restano in fondo in entrambi i versi
    if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null) || compareKeys(a.key, b.key);
    return (cfg.sort === 'value-asc' ? a.value - b.value : b.value - a.value) || compareKeys(a.key, b.key);
  });
  return {
    rowKeys: list.map((r) => r.key),
    colKeys,
    cells: list.map((r) => colKeys.map((c) => r.cells.get(c)?.result(agg) ?? null)),
    rowTotals: list.map((r) => r.value),
    colTotals: colKeys.map((c) => cols.get(c)!.result(agg)),
    grand: grand.result(agg),
    records,
    ignored,
  };
}

/** Le percentuali hanno senso solo per le aggregazioni che si sommano. */
export const canPercent = (agg: Agg): boolean => agg === 'sum' || agg === 'count';

/** Sostituisce i valori con la percentuale del totale generale, di riga o di colonna. */
export function toPercent(r: PivotResult, mode: Percent): PivotResult {
  if (mode === 'none') return r;
  const share = (v: number | null, of: number | null) => (v === null || !of ? null : (v / of) * 100);
  return {
    ...r,
    cells: r.cells.map((row, i) => row.map((v, j) => share(v, mode === 'row' ? r.rowTotals[i] : mode === 'col' ? r.colTotals[j] : r.grand))),
    rowTotals: r.rowTotals.map((v) => share(v, mode === 'row' ? v : r.grand)),
    colTotals: r.colTotals.map((v) => share(v, mode === 'col' ? v : r.grand)),
    grand: share(r.grand, r.grand),
  };
}

/** CSV (RFC 4180) con le celle che sembrano formule rese innocue per i fogli di calcolo. */
export function toCsv(rows: readonly (readonly string[])[], delimiter: ',' | ';'): string {
  const cell = (s: string) => {
    const safe = /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+([.,]\d+)?%?$/.test(s) ? `'${s}` : s;
    return /["\r\n]/.test(safe) || safe.includes(delimiter) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return rows.map((r) => r.map(cell).join(delimiter)).join('\r\n');
}

/** Numero per il CSV: senza separatore delle migliaia, con il decimale della lingua. */
export function csvNumber(n: number, convention: Convention, maxFrac = 6): string {
  const s = String(Number(n.toFixed(maxFrac)));
  return convention === 'it' ? s.replace('.', ',') : s;
}
