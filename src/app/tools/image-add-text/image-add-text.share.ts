// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { ALIGNS, FONTS, LIMITS, OUT_FORMATS, isHexColor } from './image-add-text';

const color = { type: 'string', max: 7, valid: isHexColor } as const;

/** Nel link finisce solo lo stile: mai l'immagine, i testi o le posizioni. */
export const SHARE_SCHEMA: Schema = {
  font: { type: 'enum', values: FONTS },
  size: { type: 'number', ...LIMITS.size, int: true },
  bold: { type: 'boolean' },
  italic: { type: 'boolean' },
  uppercase: { type: 'boolean' },
  align: { type: 'enum', values: ALIGNS },
  color,
  outline: { type: 'number', ...LIMITS.outline, int: true },
  outlineColor: color,
  box: { type: 'boolean' },
  boxColor: color,
  boxOpacity: { type: 'number', ...LIMITS.boxOpacity, int: true },
  width: { type: 'number', ...LIMITS.width, int: true },
  format: { type: 'enum', values: OUT_FORMATS },
  quality: { type: 'number', min: 10, max: 100, int: true },
};
