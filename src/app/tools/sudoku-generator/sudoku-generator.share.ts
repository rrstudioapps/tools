// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { DIFFICULTIES } from './sudoku-generator';

/** Nel link solo seme e difficoltà (e le opzioni del PDF): lo schema si ricostruisce da lì, mai le cifre inserite. */
export const SHARE_SCHEMA: Schema = {
  seed: { type: 'string', max: 44 },
  level: { type: 'enum', values: [...DIFFICULTIES] },
  count: { type: 'number', min: 1, max: 24, int: true },
  perPage: { type: 'number', min: 1, max: 6, int: true },
  solutions: { type: 'boolean' },
};
