// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { DIALECTS, MAX_BATCH } from './csv-to-sql';

/** Nel link solo le opzioni: mai il CSV né il nome della tabella. */
export const SHARE_SCHEMA: Schema = {
  dialect: { type: 'enum', values: DIALECTS },
  header: { type: 'boolean' },
  infer: { type: 'boolean' },
  create: { type: 'boolean' },
  emptyAsNull: { type: 'boolean' },
  batch: { type: 'number', min: 1, max: MAX_BATCH, int: true },
  names: { type: 'enum', values: ['keep', 'snake'] },
  dates: { type: 'enum', values: ['iso', 'dmy', 'mdy'] },
  delimiter: { type: 'enum', values: ['auto', ',', ';', '\t', '|'] },
};
