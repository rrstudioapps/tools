// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { CHORD_IDS, ROOT_IDS, SCALE_IDS } from './chord-scale-finder';

/** Modalità, fondamentale, tipo, note scritte e nomi delle note. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['chord', 'scale', 'find'] },
  root: { type: 'enum', values: ROOT_IDS },
  chord: { type: 'enum', values: CHORD_IDS },
  scale: { type: 'enum', values: SCALE_IDS },
  notes: { type: 'string', max: 100 },
  notation: { type: 'enum', values: ['it', 'en'] },
};
