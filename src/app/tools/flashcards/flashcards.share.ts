// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Il mazzo entra nel link solo se sta in questo limite; i progressi mai. */
export const MAX_SHARED_TEXT = 5000;

export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: MAX_SHARED_TEXT },
  sep: { type: 'enum', values: ['auto', 'tab', 'semicolon', 'comma'] },
  header: { type: 'boolean' },
  shuffle: { type: 'boolean' },
  reverse: { type: 'boolean' },
  written: { type: 'boolean' },
  flip: { type: 'enum', values: ['long', 'short'] },
};
