// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_COUNT, MAX_DEN, MAX_SEED, MAX_TABLE, MIN_DEN, MIN_TABLE } from './math-worksheets';

export const MAX_TITLE = 60;

/** Nel link tutte le impostazioni, seme compreso: chi lo apre vede la stessa scheda. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['sheet', 'table'] },
  ops: { type: 'string', max: 30 },
  aMin: { type: 'string', max: 4 },
  aMax: { type: 'string', max: 4 },
  bMin: { type: 'string', max: 4 },
  bMax: { type: 'string', max: 4 },
  carry: { type: 'enum', values: ['any', 'with', 'without'] },
  remainder: { type: 'boolean' },
  sameDen: { type: 'boolean' },
  maxDen: { type: 'number', min: MIN_DEN, max: MAX_DEN, int: true },
  count: { type: 'number', min: 1, max: MAX_COUNT, int: true },
  columns: { type: 'enum', values: [2, 3, 4] },
  seed: { type: 'number', min: 0, max: MAX_SEED, int: true },
  size: { type: 'number', min: MIN_TABLE, max: MAX_TABLE, int: true },
  blank: { type: 'boolean' },
  solutions: { type: 'boolean' },
  title: { type: 'string', max: MAX_TITLE },
};
