// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link impostazioni e tracciato (nomi delle colonne compresi), mai i dati. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['toCsv', 'toFixed'] },
  delimiter: { type: 'enum', values: ['auto', ',', ';', '\t', '|'] },
  header: { type: 'boolean' },
  trim: { type: 'boolean' },
  layout: { type: 'string', max: 6000 },
};
