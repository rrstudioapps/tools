// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { neutralizeFormula } from '../csv-json-converter/convert';

/** Logica pura dell'editor CSV: ogni operazione restituisce una tabella nuova (serve per annulla/ripeti). */

export const MAX_ROWS = 100_000;
export const MAX_COLUMNS = 200;
export const MAX_CELLS = 2_000_000;
export const PAGE_SIZE = 50;
export const MAX_HISTORY = 30;

export interface Column {
  /** Indice fisso della cella nelle righe: riordinare le colonne non tocca i dati. */
  key: number;
  name: string;
  hidden: boolean;
}
export interface Sheet {
  columns: Column[];
  rows: string[][];
  /** Vero se i nomi delle colonne sono la prima riga del file (e vanno riscritti in uscita). */
  header: boolean;
}

export type SheetError = 'empty' | 'tooManyRows' | 'tooManyColumns' | 'tooManyCells';

/** Righe lette dal CSV → tabella rettangolare. Senza intestazione le colonne si chiamano col1, col2… */
export function toSheet(matrix: readonly (readonly string[])[], header: boolean): Sheet | { error: SheetError } {
  if (matrix.length === 0) return { error: 'empty' };
  const count = matrix.length - (header ? 1 : 0);
  if (count > MAX_ROWS) return { error: 'tooManyRows' };
  let width = 0;
  for (const r of matrix) width = Math.max(width, r.length);
  if (width > MAX_COLUMNS) return { error: 'tooManyColumns' };
  if (width * count > MAX_CELLS) return { error: 'tooManyCells' };
  const columns = Array.from({ length: width }, (_, i) => ({
    key: i,
    name: (header ? (matrix[0][i] ?? '') : '') || `col${i + 1}`,
    hidden: false,
  }));
  const rows = matrix.slice(header ? 1 : 0).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
  return { columns, rows, header };
}

/** Passa la prima riga a nomi di colonna, o i nomi a prima riga, senza perdere dati. */
export function setHeader(s: Sheet, header: boolean): Sheet {
  if (header === s.header) return s;
  if (header) {
    const [first, ...rows] = s.rows;
    if (!first) return { ...s, header };
    return { header, rows, columns: s.columns.map((c, i) => ({ ...c, name: first[c.key] || `col${i + 1}` })) };
  }
  const row = Array<string>(s.rows[0]?.length ?? s.columns.reduce((n, c) => Math.max(n, c.key + 1), 0)).fill('');
  for (const c of s.columns) row[c.key] = c.name;
  return { header, rows: [row, ...s.rows], columns: s.columns.map((c, i) => ({ ...c, name: `col${i + 1}` })) };
}

export function renameColumn(s: Sheet, key: number, name: string): Sheet {
  return { ...s, columns: s.columns.map((c) => (c.key === key ? { ...c, name } : c)) };
}

/** Sposta la colonna di un posto a sinistra (-1) o a destra (+1). */
export function moveColumn(s: Sheet, key: number, delta: -1 | 1): Sheet {
  const from = s.columns.findIndex((c) => c.key === key);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= s.columns.length) return s;
  const columns = s.columns.slice();
  [columns[from], columns[to]] = [columns[to], columns[from]];
  return { ...s, columns };
}

export function toggleHidden(s: Sheet, key: number): Sheet {
  return { ...s, columns: s.columns.map((c) => (c.key === key ? { ...c, hidden: !c.hidden } : c)) };
}

/** Elimina la colonna: le celle restano nelle righe ma non sono più raggiungibili né esportate. */
export function deleteColumn(s: Sheet, key: number): Sheet {
  return { ...s, columns: s.columns.filter((c) => c.key !== key) };
}

export function setCell(s: Sheet, row: number, key: number, value: string): Sheet {
  if (row < 0 || row >= s.rows.length || s.rows[row][key] === value) return s;
  const rows = s.rows.slice();
  rows[row] = rows[row].slice();
  rows[row][key] = value;
  return { ...s, rows };
}

export function addRow(s: Sheet): Sheet {
  if (s.rows.length >= MAX_ROWS) return s;
  const width = s.rows[0]?.length ?? s.columns.reduce((n, c) => Math.max(n, c.key + 1), 0);
  return { ...s, rows: [...s.rows, Array<string>(width).fill('')] };
}

export function deleteRow(s: Sheet, row: number): Sheet {
  return { ...s, rows: s.rows.filter((_, i) => i !== row) };
}

/** Indici delle righe che contengono, in ogni colonna filtrata, il testo cercato (senza badare alle maiuscole). */
export function filterRows(s: Sheet, filters: Readonly<Record<number, string>>): number[] {
  const active = s.columns
    .map((c) => ({ key: c.key, text: (filters[c.key] ?? '').toLowerCase() }))
    .filter((f) => f.text !== '');
  const out: number[] = [];
  for (let i = 0; i < s.rows.length; i++) {
    const row = s.rows[i];
    if (active.every((f) => row[f.key].toLowerCase().includes(f.text))) out.push(i);
  }
  return out;
}

const NUMBER = /^\s*-?\d+([.,]\d+)?\s*$/;
const COLLATOR = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });

/** Ordine: prima i numeri (per valore), poi il testo; le celle vuote sempre in fondo, in entrambi i versi. */
export function sortRows(s: Sheet, key: number, direction: 'asc' | 'desc'): Sheet {
  const sign = direction === 'asc' ? 1 : -1;
  const rows = s.rows.slice().sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;
    const nx = NUMBER.test(x);
    const ny = NUMBER.test(y);
    if (nx && ny) return sign * (Number(x.trim().replace(',', '.')) - Number(y.trim().replace(',', '.')));
    if (nx !== ny) return sign * (nx ? -1 : 1);
    return sign * COLLATOR.compare(x, y);
  });
  return { ...s, rows };
}

/** Toglie le righe uguali nelle colonne scelte (tiene la prima). */
export function dedupe(s: Sheet, keys: readonly number[]): { sheet: Sheet; removed: number } {
  if (keys.length === 0) return { sheet: s, removed: 0 };
  const seen = new Set<string>();
  const rows = s.rows.filter((r) => {
    const id = JSON.stringify(keys.map((k) => r[k]));
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return { sheet: { ...s, rows }, removed: s.rows.length - rows.length };
}

/** Applica `change` alle celle delle colonne indicate; le righe invariate restano le stesse. */
function mapCells(s: Sheet, keys: readonly number[], change: (v: string) => string): { sheet: Sheet; changed: number } {
  let changed = 0;
  const rows = s.rows.map((r) => {
    let copy: string[] | null = null;
    for (const k of keys) {
      const next = change(r[k]);
      if (next !== r[k]) {
        copy ??= r.slice();
        copy[k] = next;
        changed++;
      }
    }
    return copy ?? r;
  });
  return { sheet: changed ? { ...s, rows } : s, changed };
}

export interface ReplaceOptions {
  find: string;
  replace: string;
  /** Colonna in cui cercare; null = tutte quelle visibili. */
  key: number | null;
  matchCase: boolean;
  wholeCell: boolean;
}

/** Trova e sostituisci testo semplice (niente espressioni regolari). `changed` conta le celle modificate. */
export function findReplace(s: Sheet, o: ReplaceOptions): { sheet: Sheet; changed: number } {
  if (o.find === '') return { sheet: s, changed: 0 };
  const keys = o.key === null ? visibleColumns(s).map((c) => c.key) : [o.key];
  const escaped = o.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(o.wholeCell ? `^(?:${escaped})$` : escaped, o.matchCase ? 'gu' : 'giu');
  return mapCells(s, keys, (v) => v.replace(pattern, () => o.replace));
}

/** Toglie gli spazi all'inizio e alla fine e riduce quelli ripetuti; gli a capo restano. */
export function trimCells(s: Sheet): { sheet: Sheet; changed: number } {
  return mapCells(
    s,
    s.columns.map((c) => c.key),
    (v) => v.replace(/[^\S\r\n]+/g, ' ').trim(),
  );
}

export function visibleColumns(s: Sheet): Column[] {
  return s.columns.filter((c) => !c.hidden);
}

/** Righe da scrivere nel CSV: solo le colonne visibili, nell'ordine attuale. */
export function exportRows(
  s: Sheet,
  opts: { neutralize: boolean; indexes?: readonly number[] },
): string[][] {
  const cols = visibleColumns(s);
  const safe = (v: string): string => (opts.neutralize ? neutralizeFormula(v) : v);
  const source = opts.indexes ? opts.indexes.map((i) => s.rows[i]) : s.rows;
  const body = source.map((r) => cols.map((c) => safe(r[c.key])));
  return s.header ? [cols.map((c) => safe(c.name)), ...body] : body;
}

export interface History {
  past: Sheet[];
  present: Sheet;
  future: Sheet[];
}

export function startHistory(sheet: Sheet): History {
  return { past: [], present: sheet, future: [] };
}

/** Aggiunge un passo; se la tabella non è cambiata non succede nulla. */
export function commit(h: History, next: Sheet): History {
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-MAX_HISTORY), present: next, future: [] };
}

export function undo(h: History): History {
  const prev = h.past.at(-1);
  return prev ? { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] } : h;
}

export function redo(h: History): History {
  const [next, ...rest] = h.future;
  return next ? { past: [...h.past, h.present], present: next, future: rest } : h;
}
