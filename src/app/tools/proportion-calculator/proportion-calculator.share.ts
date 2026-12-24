// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Modalità e valori inseriti: numeri e nomi di comodo, niente di segreto. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['proportion', 'three', 'compound', 'split'] },
  terms: { type: 'strings', maxItems: 4, maxLength: 30 },
  three: { type: 'strings', maxItems: 3, maxLength: 30 },
  inverse: { type: 'boolean' },
  base: { type: 'string', max: 30 },
  names: { type: 'strings', maxItems: 8, maxLength: 40 },
  from: { type: 'strings', maxItems: 8, maxLength: 30 },
  to: { type: 'strings', maxItems: 8, maxLength: 30 },
  inv: { type: 'strings', maxItems: 8, maxLength: 1 },
  total: { type: 'string', max: 30 },
  list: { type: 'string', max: 4000 },
  splitInverse: { type: 'boolean' },
};
