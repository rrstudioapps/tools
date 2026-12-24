// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { SHAPE_IDS } from './geometry-calculator';

/** Figura, unità e misure inserite. */
export const SHARE_SCHEMA: Schema = {
  shape: { type: 'enum', values: SHAPE_IDS },
  unit: { type: 'enum', values: ['none', 'mm', 'cm', 'm', 'in'] },
  dims: { type: 'strings', maxItems: 3, maxLength: 30 },
  target: { type: 'string', max: 30 },
};
