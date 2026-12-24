// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS, isHexColor } from './gif-maker';

/** Solo le impostazioni della GIF: mai le immagini. */
export const SHARE_SCHEMA: Schema = {
  delay: { type: 'number', min: LIMITS.delayMs.min, max: LIMITS.delayMs.max, int: true },
  plays: { type: 'number', min: LIMITS.plays.min, max: LIMITS.plays.max, int: true },
  width: { type: 'number', min: LIMITS.side.min, max: LIMITS.side.max, int: true },
  height: { type: 'number', min: LIMITS.side.min, max: LIMITS.side.max, int: true },
  fit: { type: 'enum', values: ['contain', 'fill'] },
  bg: { type: 'string', max: 7, valid: isHexColor },
  dither: { type: 'boolean' },
  colors: { type: 'number', min: LIMITS.colors.min, max: LIMITS.colors.max, int: true },
};
