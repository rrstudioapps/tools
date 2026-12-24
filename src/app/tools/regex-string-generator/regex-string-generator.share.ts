// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_PATTERN } from './regex-string-generator';

/** Espressione e impostazioni: non le stringhe generate. */
export const SHARE_SCHEMA: Schema = {
  pattern: { type: 'string', max: MAX_PATTERN },
  i: { type: 'boolean' },
  s: { type: 'boolean' },
  u: { type: 'boolean' },
  full: { type: 'boolean' },
  count: { type: 'number', min: 1, max: 100, int: true },
  extra: { type: 'number', min: 0, max: 50, int: true },
  seed: { type: 'string', max: 40 },
};
