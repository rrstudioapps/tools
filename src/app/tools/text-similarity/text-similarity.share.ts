// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { NGRAM_SIZES, PASSAGE_SIZES } from './text-similarity';

/** Ogni testo entra nel link solo se sta in questo limite. */
export const MAX_SHARED_TEXT = 3000;

export const SHARE_SCHEMA: Schema = {
  a: { type: 'string', max: MAX_SHARED_TEXT },
  b: { type: 'string', max: MAX_SHARED_TEXT },
  case: { type: 'boolean' },
  spaces: { type: 'boolean' },
  punct: { type: 'boolean' },
  ngram: { type: 'enum', values: NGRAM_SIZES },
  passage: { type: 'enum', values: PASSAGE_SIZES },
};
