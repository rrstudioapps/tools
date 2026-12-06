// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni nel link di condivisione: ricerca, testo e codici del convertitore. */
export const SHARE_SCHEMA: Schema = {
  query: { type: 'string', max: 40 },
  text: { type: 'string', max: 500 },
  codes: { type: 'string', max: 4000 },
  base: { type: 'enum', values: ['dec', 'hex', 'oct', 'bin'] },
};
