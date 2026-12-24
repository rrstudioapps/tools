// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['factor', 'gcd', 'range'] },
  num: { type: 'string', max: 30 },
  list: { type: 'string', max: 600 },
  from: { type: 'string', max: 30 },
  to: { type: 'string', max: 30 },
};
