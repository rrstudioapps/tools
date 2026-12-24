// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema, ShareData } from '../../shared/share-state';
import {
  EQUAL,
  MAX_EXPENSES,
  MAX_NAME,
  MAX_TABLES,
  MAX_UNITS,
  type Condo,
} from './ripartizione-spese-condominio';

/** Nel link: tabelle, unità e spese digitate. Ogni riga è un testo con i valori separati da tabulazioni. */
export const SHARE_SCHEMA: Schema = {
  tables: { type: 'strings', maxItems: MAX_TABLES, maxLength: MAX_NAME },
  units: { type: 'strings', maxItems: MAX_UNITS, maxLength: 200 },
  expenses: { type: 'strings', maxItems: MAX_EXPENSES, maxLength: 120 },
};

const clean = (s: string): string => s.replace(/\t/g, ' ');

export function encodeCondo(condo: Condo): ShareData {
  return {
    tables: [...condo.tables],
    units: condo.units.map((u) => [u.name, ...u.shares].map(clean).join('\t')),
    expenses: condo.expenses.map((e) =>
      [clean(e.label), clean(e.amount), String(e.table)].join('\t'),
    ),
  };
}

/** null se nel link mancano tabelle o unità. */
export function decodeCondo(data: ShareData): Condo | null {
  const list = (key: string): string[] => {
    const v = data[key];
    return Array.isArray(v) ? v : [];
  };
  const tables = list('tables');
  const units = list('units');
  if (!tables.length || !units.length) return null;
  return {
    tables,
    units: units.map((row) => {
      const [name, ...shares] = row.split('\t');
      return { name: name.slice(0, MAX_NAME), shares: tables.map((_, i) => shares[i] ?? '') };
    }),
    expenses: (list('expenses').length ? list('expenses') : ['']).map((row) => {
      const [label = '', amount = '', raw = ''] = row.split('\t');
      const table = Number(raw);
      const known = Number.isInteger(table) && table >= EQUAL && table < tables.length;
      return { label: label.slice(0, MAX_NAME), amount, table: known ? table : 0 };
    }),
  };
}
