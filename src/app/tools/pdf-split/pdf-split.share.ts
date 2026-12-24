// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_MB, MIN_MB } from './pdf-split';

/** Solo le impostazioni finiscono nel link (mai il PDF). */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['bookmarks', 'size', 'blank'] },
  maxMb: { type: 'number', min: MIN_MB, max: MAX_MB },
  threshold: { type: 'number', min: 0, max: 5 },
};
