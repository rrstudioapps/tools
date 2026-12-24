// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_MIN_LENGTH } from './word-frequency';

/** Il testo entra nel link solo se sta in questo limite. */
export const MAX_SHARED_TEXT = 5000;
export const MAX_EXCLUDE = 500;

export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: MAX_SHARED_TEXT },
  size: { type: 'enum', values: ['1', '2', '3'] },
  stop: { type: 'enum', values: ['auto', 'it', 'en', 'none'] },
  exclude: { type: 'string', max: MAX_EXCLUDE },
  case: { type: 'boolean' },
  elisions: { type: 'boolean' },
  numbers: { type: 'boolean' },
  min: { type: 'number', min: 1, max: MAX_MIN_LENGTH, int: true },
  show: { type: 'enum', values: ['all', 'repeated', 'hapax'] },
};
