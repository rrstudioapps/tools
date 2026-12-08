// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni di output: mai il contenuto della tabella. */
export const SHARE_SCHEMA: Schema = {
  format: { type: 'enum', values: ['markdown', 'csv', 'tsv'] },
  aligned: { type: 'boolean' },
};
