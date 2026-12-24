// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { CROSS_ORIGINS, TAG_KINDS } from './sri-hash-generator';

/** Testo, indirizzo e impostazioni del tag: mai i file. */
export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: 4000 },
  url: { type: 'string', max: 1000 },
  kind: { type: 'enum', values: [...TAG_KINDS] },
  cross: { type: 'enum', values: [...CROSS_ORIGINS] },
  use256: { type: 'boolean' },
  use384: { type: 'boolean' },
  use512: { type: 'boolean' },
  expected: { type: 'string', max: 2000 },
};
