// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { isHexColor } from '../image-redact/image-redact';
import { LIMITS, MODES, OUT_FORMATS } from './duotone-image';

const color = { type: 'string', max: 7, valid: isHexColor } as const;

/** Nel link finiscono solo colori, cursori e formato: mai la foto. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: MODES },
  shadow: color,
  mid: color,
  highlight: color,
  midpoint: { type: 'number', ...LIMITS.midpoint, int: true },
  brightness: { type: 'number', ...LIMITS.brightness, int: true },
  contrast: { type: 'number', ...LIMITS.contrast, int: true },
  intensity: { type: 'number', ...LIMITS.intensity, int: true },
  invert: { type: 'boolean' },
  format: { type: 'enum', values: OUT_FORMATS },
  quality: { type: 'number', min: 10, max: 100, int: true },
};
