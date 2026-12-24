// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { BLOCKS, CATEGORY_IDS } from './periodic-table';

/** Ricerca, filtri ed elemento scelto. */
export const SHARE_SCHEMA: Schema = {
  query: { type: 'string', max: 40 },
  block: { type: 'enum', values: ['', ...BLOCKS] },
  category: { type: 'enum', values: ['', ...CATEGORY_IDS] },
  z: { type: 'number', min: 1, max: 118, int: true },
};
