// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_TEXT } from './org-chart';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['indent', 'table'] },
  text: { type: 'string', max: MAX_TEXT },
  table: { type: 'string', max: MAX_TEXT },
  orientation: { type: 'enum', values: ['vertical', 'horizontal'] },
  colors: { type: 'boolean' },
};
