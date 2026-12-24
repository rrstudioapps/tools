// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni finiscono nel link (mai i PDF). */
export const SHARE_SCHEMA: Schema = {
  layer: { type: 'enum', values: ['under', 'over'] },
  pages: { type: 'enum', values: ['all', 'first', 'others'] },
  fit: { type: 'enum', values: ['fit', 'center'] },
  stampPage: { type: 'number', min: 1, max: 1000, int: true },
};
