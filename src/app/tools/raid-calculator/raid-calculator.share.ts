// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LEVELS } from './raid-calculator';

export const MAX_ROWS = 8;

export const SHARE_SCHEMA: Schema = {
  level: { type: 'enum', values: LEVELS },
  unit: { type: 'enum', values: ['TB', 'GB', 'TiB'] },
  counts: { type: 'strings', maxItems: MAX_ROWS, maxLength: 6 },
  sizes: { type: 'strings', maxItems: MAX_ROWS, maxLength: 16 },
  groups: { type: 'string', max: 4 },
  spareCount: { type: 'string', max: 4 },
  spareSize: { type: 'string', max: 16 },
};
