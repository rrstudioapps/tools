// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { BRAILLE_LANGS, MAX_CELLS, MIN_CELLS } from './braille-translator';

export const MAX_SHARED = 2000;

/** Impostazioni e testo che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  lang: { type: 'enum', values: BRAILLE_LANGS },
  direction: { type: 'enum', values: ['to', 'from'] },
  text: { type: 'string', max: MAX_SHARED },
  cells: { type: 'number', min: MIN_CELLS, max: MAX_CELLS, int: true },
  empty: { type: 'boolean' },
  large: { type: 'boolean' },
};
