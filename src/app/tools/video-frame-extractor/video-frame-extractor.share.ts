// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './video-frame-extractor';

/** Solo le impostazioni: né il video né i fotogrammi finiscono nel link. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['single', 'interval', 'sheet'] },
  format: { type: 'enum', values: ['png', 'jpg'] },
  quality: { type: 'number', ...LIMITS.quality, int: true },
  width: { type: 'number', ...LIMITS.width, int: true },
  start: { type: 'string', max: 20 },
  end: { type: 'string', max: 20 },
  every: { type: 'number', ...LIMITS.every },
  fps: { type: 'number', ...LIMITS.fps },
  cols: { type: 'number', ...LIMITS.cols, int: true },
  rows: { type: 'number', ...LIMITS.rows, int: true },
  cell: { type: 'number', ...LIMITS.cell, int: true },
  stamps: { type: 'boolean' },
};
