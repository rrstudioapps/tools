// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_SHARED_TEXT } from './typing-test';

/** Impostazioni e testo proprio (se breve); mai quello che si sta scrivendo né i risultati. */
export const SHARE_SCHEMA: Schema = {
  source: { type: 'enum', values: ['words', 'custom'] },
  lang: { type: 'enum', values: ['it', 'en'] },
  duration: { type: 'number', min: 0, max: 120, int: true },
  text: { type: 'string', max: MAX_SHARED_TEXT },
};
