// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { BACKGROUNDS, LIMITS, SHAPES, isHexColor, type NumberKey } from './image-frame';

const num = (k: NumberKey) => ({ type: 'number', min: LIMITS[k].min, max: LIMITS[k].max, int: true }) as const;
const color = { type: 'string', max: 7, valid: isHexColor } as const;

/** Nel link finiscono solo le impostazioni della cornice: mai l'immagine. */
export const SHARE_SCHEMA: Schema = {
  shape: { type: 'enum', values: SHAPES },
  background: { type: 'enum', values: BACKGROUNDS },
  padding: num('padding'),
  radius: num('radius'),
  border: num('border'),
  shadow: num('shadow'),
  angle: num('angle'),
  color,
  color2: color,
  borderColor: color,
  format: { type: 'enum', values: ['png', 'jpeg', 'webp'] },
};
