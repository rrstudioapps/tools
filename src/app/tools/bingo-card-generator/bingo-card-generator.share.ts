// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_CARDS, MAX_SEED, MAX_SERIES, WORD_SIZES } from './bingo-card-generator';

export const MAX_SHARED_TEXT = 5000;
export const MAX_TITLE = 60;

/** Nel link le impostazioni, il titolo e le voci del bingo di parole. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['tombola', 'bingo75', 'words'] },
  seed: { type: 'number', min: 0, max: MAX_SEED, int: true },
  series: { type: 'number', min: 1, max: MAX_SERIES, int: true },
  cards: { type: 'number', min: 1, max: MAX_CARDS, int: true },
  size: { type: 'enum', values: WORD_SIZES },
  freeCenter: { type: 'boolean' },
  words: { type: 'string', max: MAX_SHARED_TEXT },
  title: { type: 'string', max: MAX_TITLE },
  format: { type: 'enum', values: ['a4', 'letter'] },
  perTombola: { type: 'enum', values: [3, 6] },
  perBingo: { type: 'enum', values: [1, 2, 4, 6] },
};
