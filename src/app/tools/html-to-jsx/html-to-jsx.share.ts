// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo le opzioni: il markup incollato non viene mai incluso. */
export const SHARE_SCHEMA: Schema = {
  component: { type: 'boolean' },
  name: { type: 'string', max: 60 },
  spreadProps: { type: 'boolean' },
  typescript: { type: 'boolean' },
  comments: { type: 'boolean' },
  indent: { type: 'enum', values: [2, 4] },
};
