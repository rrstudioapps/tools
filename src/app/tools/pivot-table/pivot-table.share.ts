// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { AGGS, CONVENTIONS, PERCENTS, SORTS } from './pivot-table';

/** Solo le impostazioni (le colonne per posizione): i dati incollati non finiscono mai nel link. */
export const SHARE_SCHEMA: Schema = {
  header: { type: 'boolean' },
  row: { type: 'number', min: -1, max: 500, int: true },
  row2: { type: 'number', min: -1, max: 500, int: true },
  col: { type: 'number', min: -1, max: 500, int: true },
  value: { type: 'number', min: -2, max: 500, int: true },
  agg: { type: 'enum', values: AGGS },
  percent: { type: 'enum', values: PERCENTS },
  sort: { type: 'enum', values: SORTS },
  numbers: { type: 'enum', values: CONVENTIONS },
};
