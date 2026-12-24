// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './mind-map-maker';

export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: LIMITS.text },
  sides: { type: 'enum', values: ['right', 'both'] },
  colors: { type: 'boolean' },
};
