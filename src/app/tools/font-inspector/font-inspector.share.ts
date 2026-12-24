// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo il testo di prova e le impostazioni: mai il file. */
export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: 300 },
  size: { type: 'number', min: 8, max: 160, int: true },
  range: { type: 'boolean' },
};
