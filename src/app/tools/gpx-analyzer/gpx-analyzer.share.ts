// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni: la traccia (dati di posizione) non finisce mai nel link. */
export const SHARE_SCHEMA: Schema = {
  smoothing: { type: 'enum', values: ['none', 'light', 'medium', 'strong'] },
  unit: { type: 'enum', values: ['km', 'mi'] },
  trim: { type: 'enum', values: [0, 100, 200, 500, 1000] },
  tolerance: { type: 'enum', values: [0, 2, 5, 10, 25] },
  noTimes: { type: 'boolean' },
};
