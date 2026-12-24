// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_COLS, MAX_CUSTOM, MIN_COLS, SET_IDS } from './image-to-ascii';

/** Nel link finiscono solo le impostazioni, mai l'immagine. */
export const SHARE_SCHEMA: Schema = {
  cols: { type: 'number', min: MIN_COLS, max: MAX_COLS, int: true },
  set: { type: 'enum', values: SET_IDS },
  // il limite è in unità UTF-16: il doppio dei caratteri ammessi
  custom: { type: 'string', max: MAX_CUSTOM * 2 },
  color: { type: 'boolean' },
  invert: { type: 'boolean' },
  brightness: { type: 'number', min: -100, max: 100, int: true },
  contrast: { type: 'number', min: -100, max: 100, int: true },
};
