// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo le impostazioni: mai l'immagine. */
export const SHARE_SCHEMA: Schema = {
  width: { type: 'string', max: 4 },
  colors: { type: 'string', max: 3 },
  count: { type: 'string', max: 3 },
  style: { type: 'enum', values: ['both', 'symbols', 'colors'] },
};
