// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { FORMATS, FRAME_RATES } from './subtitle-editor';

/** Solo impostazioni: mai i sottotitoli caricati. */
export const SHARE_SCHEMA: Schema = {
  output: { type: 'enum', values: ['auto', ...FORMATS] },
  mode: { type: 'enum', values: ['none', 'shift', 'fps', 'points'] },
  shift: { type: 'string', max: 12 },
  fpsFrom: { type: 'enum', values: FRAME_RATES },
  fpsTo: { type: 'enum', values: FRAME_RATES },
  tags: { type: 'boolean' },
  sdh: { type: 'boolean' },
  fix: { type: 'boolean' },
  maxCps: { type: 'number', min: 5, max: 60, int: true },
  maxLine: { type: 'number', min: 20, max: 100, int: true },
};
