// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni: il codice incollato non finisce mai nel link. */
export const SHARE_SCHEMA: Schema = {
  lang: { type: 'enum', values: ['css', 'html'] },
  action: { type: 'enum', values: ['minify', 'beautify'] },
  indent: { type: 'enum', values: ['2', '4', 'tab'] },
};
