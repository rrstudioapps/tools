// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { DIRECTIONS, FLEX_ALIGN_CONTENT, FLEX_ALIGN_ITEMS, FLEX_JUSTIFY, GRID_ALIGN_ITEMS, GRID_CONTENT, GRID_JUSTIFY_ITEMS, MAX_AREA_SIDE, MAX_COUNT, MAX_GAP, MAX_TEMPLATE, MAX_TRACKS, WRAPS } from './css-layout-generator';

const union = (...lists: readonly (readonly string[])[]): string[] => [...new Set(lists.flat())];

/** Solo le impostazioni del layout: niente di personale, ma ogni campo ha comunque limiti precisi. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['grid', 'flex'] },
  count: { type: 'number', min: 1, max: MAX_COUNT, int: true },
  gap: { type: 'number', min: 0, max: MAX_GAP, int: true },
  columnGap: { type: 'number', min: 0, max: MAX_GAP, int: true },
  colsMode: { type: 'enum', values: ['auto', 'count', 'template'] },
  colsCount: { type: 'number', min: 1, max: MAX_TRACKS, int: true },
  colsTemplate: { type: 'string', max: MAX_TEMPLATE },
  rowsMode: { type: 'enum', values: ['auto', 'count', 'template'] },
  rowsCount: { type: 'number', min: 1, max: MAX_TRACKS, int: true },
  rowsTemplate: { type: 'string', max: MAX_TEMPLATE },
  areas: { type: 'string', max: MAX_AREA_SIDE * MAX_AREA_SIDE * 32 },
  justifyItems: { type: 'enum', values: [...GRID_JUSTIFY_ITEMS] },
  alignItems: { type: 'enum', values: union(GRID_ALIGN_ITEMS, FLEX_ALIGN_ITEMS) },
  justifyContent: { type: 'enum', values: union(GRID_CONTENT, FLEX_JUSTIFY) },
  alignContent: { type: 'enum', values: union(GRID_CONTENT, FLEX_ALIGN_CONTENT) },
  direction: { type: 'enum', values: [...DIRECTIONS] },
  wrap: { type: 'enum', values: [...WRAPS] },
  grow: { type: 'number', min: 0, max: 100 },
  shrink: { type: 'number', min: 0, max: 100 },
  basis: { type: 'string', max: 12 },
  overrides: { type: 'string', max: MAX_COUNT * 30 },
};
