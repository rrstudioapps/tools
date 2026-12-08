// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo impostazioni nel link di condivisione: mai le frasi generate (chi apre il link ne genera di nuove). */
export const SHARE_SCHEMA: Schema = {
  words: { type: 'string', max: 2 },
  separator: { type: 'string', max: 20 },
  capitalize: { type: 'boolean' },
  number: { type: 'boolean' },
  symbol: { type: 'boolean' },
  lang: { type: 'enum', values: ['it', 'en'] },
  count: { type: 'string', max: 2 },
};
