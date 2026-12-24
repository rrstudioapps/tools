// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { neutralizeFormula } from '../csv-json-converter/convert';
import { safeFileName } from '../../shared/download';

/** Logica pura per unire, dividere e accostare (join) file CSV. */

export const MAX_FILES = 50;
export const MAX_ROWS = 300_000;
export const MAX_COLUMNS = 500;
export const MAX_CELLS = 3_000_000;
export const MAX_PARTS = 500;

export interface Table {
  name: string;
  header: string[];
  rows: string[][];
}

export type CmsErrorCode = 'empty' | 'tooManyRows' | 'tooManyColumns' | 'tooManyCells' | 'tooManyParts' | 'badCount';

export class CmsError extends Error {
  constructor(readonly code: CmsErrorCode) {
    super(code);
  }
}

function checkSize(rows: number, columns: number): void {
  if (rows > MAX_ROWS) throw new CmsError('tooManyRows');
  if (columns > MAX_COLUMNS) throw new CmsError('tooManyColumns');
  if (rows * columns > MAX_CELLS) throw new CmsError('tooManyCells');
}

/** Righe lette dal CSV → tabella rettangolare. Senza intestazione le colonne si chiamano col1, col2… */
export function toTable(name: string, matrix: readonly (readonly string[])[], hasHeader: boolean): Table {
  if (matrix.length === 0) throw new CmsError('empty');
  let width = 0;
  for (const r of matrix) width = Math.max(width, r.length);
  const count = matrix.length - (hasHeader ? 1 : 0);
  checkSize(count, width);
  const header = Array.from({ length: width }, (_, i) => (hasHeader ? matrix[0][i] : '') || `col${i + 1}`);
  const rows = matrix.slice(hasHeader ? 1 : 0).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
  return { name, header, rows };
}

/** Identità di una colonna: nome più numero d'ordine fra le omonime, così due colonne «id» restano due. */
function columnIds(header: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return header.map((h) => {
    const name = h.trim();
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    return JSON.stringify([name, n]);
  });
}

/** Aggiunge `_2`, `_3`… finché il nome non è libero. */
function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name}_${n}`)) n++;
  return `${name}_${n}`;
}

export interface MergeResult {
  header: string[];
  rows: string[][];
  /** Vero se i file non hanno tutti le stesse colonne (le celle mancanti restano vuote). */
  mismatch: boolean;
}

/** Mette le righe una sotto l'altra, allineando le colonne per nome anche se in ordine diverso. */
export function mergeTables(tables: readonly Table[], sourceColumn: string | null): MergeResult {
  if (tables.length === 0) throw new CmsError('empty');
  const index = new Map<string, number>();
  const header: string[] = [];
  const ids = tables.map((t) => columnIds(t.header));
  tables.forEach((t, f) => {
    ids[f].forEach((id, i) => {
      if (!index.has(id)) {
        index.set(id, header.length);
        header.push(t.header[i]);
      }
    });
  });
  const offset = sourceColumn === null ? 0 : 1;
  const total = tables.reduce((n, t) => n + t.rows.length, 0);
  checkSize(total, header.length + offset);
  const rows: string[][] = [];
  tables.forEach((t, f) => {
    const targets = ids[f].map((id) => index.get(id)! + offset);
    for (const r of t.rows) {
      const out = Array<string>(header.length + offset).fill('');
      if (offset) out[0] = t.name;
      r.forEach((v, i) => (out[targets[i]] = v));
      rows.push(out);
    }
  });
  const mismatch = ids.some((list) => list.length !== header.length);
  if (sourceColumn !== null) header.unshift(freeName(sourceColumn, new Set(header)));
  return { header, rows, mismatch };
}

export interface Part {
  /** Valore del gruppo (diviso per valore) oppure numero progressivo. */
  label: string;
  rows: string[][];
}

export function splitByCount(rows: readonly string[][], perFile: number): Part[] {
  if (!Number.isInteger(perFile) || perFile < 1) throw new CmsError('badCount');
  if (rows.length === 0) throw new CmsError('empty');
  const parts = Math.ceil(rows.length / perFile);
  if (parts > MAX_PARTS) throw new CmsError('tooManyParts');
  const width = String(parts).length;
  return Array.from({ length: parts }, (_, i) => ({
    label: String(i + 1).padStart(width, '0'),
    rows: rows.slice(i * perFile, (i + 1) * perFile),
  }));
}

/** Un gruppo per ogni valore diverso della colonna, nell'ordine in cui compaiono. */
export function splitByValue(rows: readonly string[][], column: number): Part[] {
  if (rows.length === 0) throw new CmsError('empty');
  const groups = new Map<string, string[][]>();
  for (const r of rows) {
    const value = r[column] ?? '';
    let group = groups.get(value);
    if (!group) {
      if (groups.size >= MAX_PARTS) throw new CmsError('tooManyParts');
      groups.set(value, (group = []));
    }
    group.push(r);
  }
  return [...groups].map(([label, list]) => ({ label, rows: list }));
}

/** Nomi dei file nello ZIP: senza caratteri vietati, non troppo lunghi e mai doppi (anche solo per maiuscole). */
export function partNames(labels: readonly string[], base: string, emptyLabel: string): string[] {
  const taken = new Set<string>();
  return labels.map((label) => {
    const clean = safeFileName(label, emptyLabel).slice(0, 60);
    const stem = `${base}-${clean}`;
    let name = stem;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem}_${n}`;
    taken.add(name.toLowerCase());
    return `${name}.csv`;
  });
}

export type JoinType = 'inner' | 'left';

export interface JoinResult {
  header: string[];
  rows: string[][];
  /** Righe del primo file che non hanno trovato corrispondenza. */
  unmatched: number;
}

/**
 * Accosta a ogni riga del primo file le righe del secondo con la stessa chiave. Chiavi ripetute danno più righe;
 * le chiavi vuote non corrispondono a niente. La colonna chiave del secondo file non viene ripetuta.
 */
export function joinTables(
  left: Table,
  right: Table,
  opts: { leftKey: number; rightKey: number; type: JoinType; loose: boolean },
): JoinResult {
  const norm = (v: string): string => (opts.loose ? v.trim().toLowerCase() : v);
  const lookup = new Map<string, string[][]>();
  for (const r of right.rows) {
    const key = norm(r[opts.rightKey] ?? '');
    if (key === '') continue;
    const list = lookup.get(key);
    if (list) list.push(r);
    else lookup.set(key, [r]);
  }
  const extra = right.header.map((_, i) => i).filter((i) => i !== opts.rightKey);
  const header = [...left.header];
  const taken = new Set(header);
  for (const i of extra) {
    const name = freeName(right.header[i], taken);
    taken.add(name);
    header.push(name);
  }
  const rows: string[][] = [];
  let unmatched = 0;
  const push = (row: string[]): void => {
    // il controllo è qui dentro: con chiavi ripetute il risultato cresce come il prodotto delle righe
    checkSize(rows.length + 1, header.length);
    rows.push(row);
  };
  for (const l of left.rows) {
    const key = norm(l[opts.leftKey] ?? '');
    const found = key === '' ? undefined : lookup.get(key);
    if (found) {
      for (const r of found) push([...l, ...extra.map((i) => r[i])]);
    } else {
      unmatched++;
      if (opts.type === 'left') push([...l, ...extra.map(() => '')]);
    }
  }
  return { header, rows, unmatched };
}

/** Intestazione (se richiesta) e righe pronte per la scrittura, con le formule neutralizzate se richiesto. */
export function outputRows(header: readonly string[], rows: readonly string[][], opts: { header: boolean; neutralize: boolean }): string[][] {
  const all = opts.header ? [[...header], ...rows] : [...rows];
  return opts.neutralize ? all.map((r) => r.map(neutralizeFormula)) : all;
}
