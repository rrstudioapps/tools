// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni: il testo dei file di configurazione (spesso con segreti) non entra mai nel link. */
export const SHARE_SCHEMA: Schema = {
  from: { type: 'enum', values: ['json', 'toml', 'ini', 'properties', 'env'] },
  to: { type: 'enum', values: ['json', 'toml', 'ini', 'properties', 'env'] },
  indent: { type: 'enum', values: ['2', '4', 'tab'] },
  nest: { type: 'boolean' },
  types: { type: 'boolean' },
  unicodeEscape: { type: 'boolean' },
  upperKeys: { type: 'boolean' },
};
