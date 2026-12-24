// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { isHexColor } from '../image-redact/image-redact';
import { LIMITS, PATTERNS } from './svg-pattern-generator';

const color = { type: 'string', max: 7, valid: isHexColor } as const;

export const SHARE_SCHEMA: Schema = {
  type: { type: 'enum', values: PATTERNS },
  step: { type: 'number', ...LIMITS.step, int: true },
  thickness: { type: 'number', ...LIMITS.thickness, int: true },
  angle: { type: 'number', min: 0, max: 360 },
  color,
  background: color,
  transparent: { type: 'boolean' },
  scale: { type: 'number', ...LIMITS.scale, int: true },
};
