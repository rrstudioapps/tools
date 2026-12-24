// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['mix', 'fix', 'ratio', 'percent'] },
  unknown: { type: 'enum', values: ['oil', 'fuel', 'ratio'] },
  fuel: { type: 'string', max: 12 },
  oil: { type: 'string', max: 12 },
  ratio: { type: 'string', max: 8 },
  current: { type: 'string', max: 8 },
  total: { type: 'string', max: 12 },
  parts: { type: 'string', max: 8 },
  convention: { type: 'enum', values: ['parts', 'total'] },
  from: { type: 'string', max: 8 },
  to: { type: 'string', max: 8 },
};
