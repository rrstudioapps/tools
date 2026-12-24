// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo le opzioni: mai il testo né il nome del file. */
export const SHARE_SCHEMA: Schema = {
  from: { type: 'enum', values: ['auto', 'jsonl', 'json', 'csv'] },
  to: { type: 'enum', values: ['jsonl', 'json', 'csv'] },
  typed: { type: 'boolean' },
  nested: { type: 'boolean' },
  flatten: { type: 'boolean' },
  neutralize: { type: 'boolean' },
  pretty: { type: 'boolean' },
  delimiter: { type: 'enum', values: [',', ';', '\t'] },
};
