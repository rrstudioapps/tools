// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_PERCENT, MAX_SIDE, MIN_PERCENT, PRESET_IDS } from './image-resizer';

/** Solo le impostazioni finiscono nel link: mai le immagini. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['pixels', 'percent', 'preset'] },
  w: { type: 'number', min: 0, max: MAX_SIDE, int: true },
  h: { type: 'number', min: 0, max: MAX_SIDE, int: true },
  keep: { type: 'boolean' },
  fit: { type: 'enum', values: ['stretch', 'cover', 'contain'] },
  pct: { type: 'number', min: MIN_PERCENT, max: MAX_PERCENT, int: true },
  preset: { type: 'enum', values: PRESET_IDS },
  up: { type: 'boolean' },
  fmt: { type: 'enum', values: ['original', 'jpeg', 'webp', 'png', 'avif'] },
  q: { type: 'number', min: 1, max: 100, int: true },
  bg: { type: 'string', max: 7, chars: '#0123456789abcdefABCDEF' },
};
