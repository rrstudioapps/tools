// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { ALGORITHMS, LIMITS, PALETTES } from './image-dither';

/** Nel link finiscono solo le impostazioni: mai l'immagine. */
export const SHARE_SCHEMA: Schema = {
  algorithm: { type: 'enum', values: ALGORITHMS },
  palette: { type: 'enum', values: PALETTES },
  pixel: { type: 'number', min: LIMITS.pixel.min, max: LIMITS.pixel.max, int: true },
  colors: { type: 'number', min: LIMITS.colors.min, max: LIMITS.colors.max, int: true },
  upscale: { type: 'boolean' },
};
