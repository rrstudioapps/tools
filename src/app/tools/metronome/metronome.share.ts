// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_BEATS, MAX_BPM, MIN_BPM } from './metronome';

/** Impostazioni del metronomo nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  bpm: { type: 'number', min: MIN_BPM, max: MAX_BPM, int: true },
  beats: { type: 'number', min: 1, max: MAX_BEATS, int: true },
  sub: { type: 'number', min: 1, max: 4, int: true },
  accents: { type: 'string', max: MAX_BEATS },
  volume: { type: 'number', min: 0, max: 100, int: true },
};
