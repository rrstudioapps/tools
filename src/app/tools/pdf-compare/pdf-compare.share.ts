// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { ALIGNS, THRESHOLDS, VIEWS } from './pdf-compare';

/** Nel link solo le impostazioni del confronto: mai i file, i nomi o il testo. */
export const SHARE_SCHEMA: Schema = {
  view: { type: 'enum', values: VIEWS },
  align: { type: 'enum', values: ALIGNS },
  threshold: { type: 'enum', values: THRESHOLDS.map(String) },
  ignoreCase: { type: 'boolean' },
};
