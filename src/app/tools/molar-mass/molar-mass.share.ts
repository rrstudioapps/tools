// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Formula, quantità da convertire e dati per la formula empirica. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['formula', 'empirical'] },
  formula: { type: 'string', max: 200 },
  value: { type: 'string', max: 30 },
  from: { type: 'enum', values: ['grams', 'moles', 'particles'] },
  percents: { type: 'string', max: 500 },
  molar: { type: 'string', max: 30 },
};
