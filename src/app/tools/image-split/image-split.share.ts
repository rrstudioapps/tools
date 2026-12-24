// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_SIDE_COUNT, MAX_TILE_PX, ORDERS, OUT_FORMATS, SPLIT_MODES } from './image-split';

/** Nel link finiscono solo le impostazioni: mai l'immagine né il suo nome. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: SPLIT_MODES },
  cols: { type: 'number', min: 1, max: MAX_SIDE_COUNT, int: true },
  rows: { type: 'number', min: 1, max: MAX_SIDE_COUNT, int: true },
  tileW: { type: 'number', min: 1, max: MAX_TILE_PX, int: true },
  tileH: { type: 'number', min: 1, max: MAX_TILE_PX, int: true },
  order: { type: 'enum', values: ORDERS },
  format: { type: 'enum', values: OUT_FORMATS },
  quality: { type: 'number', min: 10, max: 100, int: true },
};
