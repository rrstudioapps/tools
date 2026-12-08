// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni: il testo analizzato non entra mai nel link. */
export const SHARE_SCHEMA: Schema = {
  lang: { type: 'enum', values: ['it', 'en'] },
  wpm: { type: 'string', max: 4 },
  longAt: { type: 'string', max: 3 },
  ignoreCommon: { type: 'boolean' },
};
