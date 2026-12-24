// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Testi e impostazioni nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  a: { type: 'string', max: 3000 },
  b: { type: 'string', max: 3000 },
  accents: { type: 'boolean' },
  digits: { type: 'boolean' },
  mode: { type: 'enum', values: ['words', 'all'] },
  seed: { type: 'string', max: 40 },
};
