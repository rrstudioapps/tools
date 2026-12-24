// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_SHARED_TEXT, MAX_WORDS, MIN_WORDS } from './word-cloud';

/** Impostazioni e testo (solo se breve). */
export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: MAX_SHARED_TEXT },
  stop: { type: 'enum', values: ['auto', 'it', 'en', 'none'] },
  exclude: { type: 'string', max: 500 },
  max: { type: 'number', min: MIN_WORDS, max: MAX_WORDS, int: true },
  shape: { type: 'enum', values: ['landscape', 'square', 'portrait'] },
  palette: { type: 'enum', values: ['ink', 'ocean', 'sunset', 'forest', 'night'] },
  font: { type: 'enum', values: ['sans', 'serif', 'mono'] },
  rotation: { type: 'enum', values: ['none', 'some', 'many'] },
  seed: { type: 'number', min: 1, max: 999999, int: true },
  transparent: { type: 'boolean' },
};
