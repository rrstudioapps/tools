// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LANGS } from './json-to-code';

/** Solo le opzioni nel link di condivisione: il JSON incollato può contenere dati personali e non viaggia mai. */
export const SHARE_SCHEMA: Schema = {
  lang: { type: 'enum', values: [...LANGS] },
  rootName: { type: 'string', max: 60 },
  optional: { type: 'boolean' },
};
