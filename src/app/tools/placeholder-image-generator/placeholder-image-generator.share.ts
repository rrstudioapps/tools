// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo impostazioni: dimensioni, colori, testo, formato. Mai file né immagini. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['single', 'batch'] },
  w: { type: 'number', min: 1, max: 8000, int: true },
  h: { type: 'number', min: 1, max: 8000, int: true },
  bg: { type: 'string', max: 7 },
  fg: { type: 'string', max: 7 },
  text: { type: 'string', max: 80 },
  format: { type: 'enum', values: ['png', 'jpg', 'svg', 'webp'] },
  quality: { type: 'number', min: 10, max: 100, int: true },
  list: { type: 'string', max: 600 },
};
