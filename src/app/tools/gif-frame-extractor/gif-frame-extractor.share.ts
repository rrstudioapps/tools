// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './gif-frame-extractor';

/** Solo le impostazioni di esportazione: il file non finisce mai nel link. */
export const SHARE_SCHEMA: Schema = {
  step: { type: 'number', ...LIMITS.step, int: true },
  cols: { type: 'number', ...LIMITS.cols, int: true },
  gap: { type: 'number', ...LIMITS.gap, int: true },
  bg: { type: 'enum', values: ['transparent', 'white', 'black'] },
};
