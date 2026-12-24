// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { GROUP_FILTERS, MAX_QUERY } from './special-characters';

/** Ricerca, gruppo e simbolo scelto che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  q: { type: 'string', max: MAX_QUERY },
  group: { type: 'enum', values: GROUP_FILTERS },
  char: { type: 'string', max: 2 },
};
