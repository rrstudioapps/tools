// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['build', 'check'] },
  type: { type: 'string', max: 40 },
  scope: { type: 'string', max: 60 },
  breaking: { type: 'boolean' },
  description: { type: 'string', max: 300 },
  body: { type: 'string', max: 4000 },
  breakingText: { type: 'string', max: 1000 },
  footers: { type: 'string', max: 2000 },
  message: { type: 'string', max: 6000 },
  version: { type: 'string', max: 30 },
};
