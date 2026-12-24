// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './scoreboard';

/** Nomi e regole, mai i punteggi. */
export const SHARE_SCHEMA: Schema = {
  names: { type: 'strings', maxItems: LIMITS.players[1], maxLength: LIMITS.name },
  winning: { type: 'enum', values: ['high', 'low'] },
  target: { type: 'number', min: LIMITS.target[0], max: LIMITS.target[1], int: true },
  twoAhead: { type: 'boolean' },
  sets: { type: 'number', min: LIMITS.sets[0], max: LIMITS.sets[1], int: true },
  entry: { type: 'enum', values: ['tap', 'round'] },
  step: { type: 'number', min: 1, max: 1000, int: true },
};
