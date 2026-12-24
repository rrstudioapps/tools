// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const SHARE_SCHEMA: Schema = {
  cells: { type: 'string', max: 32 },
  names: { type: 'string', max: 40 },
  notation: { type: 'enum', values: ['algebra', 'logic', 'code'] },
  show: { type: 'enum', values: ['sop', 'pos'] },
};
