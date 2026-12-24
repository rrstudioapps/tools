// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_WPM, MIN_WPM } from './speed-reader';

/** Testo e impostazioni di lettura nel link di condivisione (non la posizione). */
export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: 5000 },
  wpm: { type: 'number', min: MIN_WPM, max: MAX_WPM, int: true },
  punctuation: { type: 'boolean' },
  longWords: { type: 'boolean' },
};
