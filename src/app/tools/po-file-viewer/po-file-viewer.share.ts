// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo impostazioni: il contenuto del file non finisce mai nel link. */
export const SHARE_SCHEMA: Schema = {
  filter: { type: 'enum', values: ['all', 'untranslated', 'fuzzy', 'translated', 'issues', 'obsolete'] },
  protect: { type: 'boolean' },
};
