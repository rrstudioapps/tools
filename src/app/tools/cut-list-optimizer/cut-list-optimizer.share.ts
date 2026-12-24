// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './cut-list-optimizer';

/** Nel link di condivisione ci sono le misure e le impostazioni (i nomi dei pezzi sono compresi). */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['bar', 'sheet'] },
  pieces: { type: 'string', max: LIMITS.text },
  stock: { type: 'string', max: 600 },
  kerf: { type: 'string', max: 10 },
  rotate: { type: 'boolean' },
};
