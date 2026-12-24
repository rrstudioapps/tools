// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { GROUPS, SIZES } from './paper-sizes';

const ids = ['custom', ...SIZES.map((s) => s.id)];

export const SHARE_SCHEMA: Schema = {
  size: { type: 'enum', values: ids },
  compare: { type: 'enum', values: ['', ...SIZES.map((s) => s.id)] },
  customW: { type: 'string', max: 12 },
  customH: { type: 'string', max: 12 },
  dpi: { type: 'string', max: 8 },
  gsm: { type: 'string', max: 8 },
  sheets: { type: 'string', max: 12 },
  extra: { type: 'string', max: 12 },
  group: { type: 'enum', values: [...GROUPS] },
};
