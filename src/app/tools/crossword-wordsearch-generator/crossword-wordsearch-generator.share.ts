// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { DIFFICULTIES, MAX_SEED, MAX_SIZE } from './crossword-wordsearch-generator';

export const MAX_SHARED_TEXT = 5000;
export const MAX_TITLE = 80;

/** Nel link le impostazioni, il titolo e l'elenco delle parole. */
export const SHARE_SCHEMA: Schema = {
  kind: { type: 'enum', values: ['search', 'cross'] },
  words: { type: 'string', max: MAX_SHARED_TEXT },
  title: { type: 'string', max: MAX_TITLE },
  difficulty: { type: 'enum', values: DIFFICULTIES },
  size: { type: 'number', min: 0, max: MAX_SIZE, int: true },
  seed: { type: 'number', min: 0, max: MAX_SEED, int: true },
  format: { type: 'enum', values: ['a4', 'letter'] },
  solution: { type: 'boolean' },
};
