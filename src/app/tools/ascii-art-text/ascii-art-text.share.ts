// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Testo e impostazioni dell'ASCII art (il testo è quello scritto dall'utente nel link, max 500 caratteri). */
export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: 500 },
  font: { type: 'enum', values: ['block', 'slant', 'small'] },
  fill: { type: 'string', max: 8 },
  width: { type: 'number', min: 20, max: 300, int: true },
  align: { type: 'enum', values: ['left', 'center', 'right'] },
  spacing: { type: 'number', min: 0, max: 3, int: true },
};
