// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_LENGTH } from './truth-table';

export const SHARE_SCHEMA: Schema = {
  expr: { type: 'string', max: MAX_LENGTH },
  other: { type: 'string', max: MAX_LENGTH },
  notation: { type: 'enum', values: ['logic', 'code', 'algebra'] },
  steps: { type: 'boolean' },
};
