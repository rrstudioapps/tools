// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS, MAX_SIDE_SHEETS } from './pdf-poster';

/** Solo le impostazioni di stampa: mai il file. */
export const SHARE_SCHEMA: Schema = {
  paper: { type: 'enum', values: ['A4', 'A3', 'Letter'] },
  orientation: { type: 'enum', values: ['auto', 'portrait', 'landscape'] },
  mode: { type: 'enum', values: ['sheets', 'scale'] },
  cols: { type: 'number', min: 1, max: MAX_SIDE_SHEETS, int: true },
  rows: { type: 'number', min: 1, max: MAX_SIDE_SHEETS, int: true },
  scale: { type: 'number', min: LIMITS.scale.min, max: LIMITS.scale.max },
  margin: { type: 'number', min: LIMITS.marginMm.min, max: LIMITS.marginMm.max },
  overlap: { type: 'number', min: LIMITS.overlapMm.min, max: LIMITS.overlapMm.max },
  marks: { type: 'boolean' },
  labels: { type: 'boolean' },
};
