// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_SERIES, MAX_SLICES, MAX_TEXT, TYPES, isHexColor } from './chart-maker';

export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: MAX_TEXT },
  type: { type: 'enum', values: TYPES },
  title: { type: 'string', max: 100 },
  yLabel: { type: 'string', max: 60 },
  values: { type: 'boolean' },
  legend: { type: 'boolean' },
  fromZero: { type: 'boolean' },
  colors: { type: 'strings', maxItems: MAX_SLICES, maxLength: 7, valid: isHexColor },
  pieSeries: { type: 'number', min: 0, max: MAX_SERIES - 1, int: true },
};
