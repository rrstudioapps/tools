// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { isHexColor } from '../image-redact/image-redact';
import { LIMITS, MEME_FONTS, OUT_FORMATS } from './meme-generator';

const color = { type: 'string', max: 7, valid: isHexColor } as const;

/** Nel link finisce solo lo stile: mai l'immagine né le scritte. */
export const SHARE_SCHEMA: Schema = {
  font: { type: 'enum', values: MEME_FONTS },
  color,
  outlineColor: color,
  outline: { type: 'number', ...LIMITS.outline, int: true },
  uppercase: { type: 'boolean' },
  barSize: { type: 'number', ...LIMITS.barSize, int: true },
  format: { type: 'enum', values: OUT_FORMATS },
  quality: { type: 'number', min: 10, max: 100, int: true },
};
