// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { KINDS, PLATFORMS } from './snowflake-id-decoder';

/** Impostazioni e identificatori nel link di condivisione (sono ID pubblici, non segreti). */
export const SHARE_SCHEMA: Schema = {
  ids: { type: 'string', max: 2000 },
  kind: { type: 'enum', values: [...KINDS] },
  platform: { type: 'enum', values: [...PLATFORMS] },
  epoch: { type: 'string', max: 40 },
  shift: { type: 'string', max: 2 },
  when: { type: 'string', max: 40 },
};
