// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Testo da sillabare e impostazioni di vista. */
export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: 2000 },
  view: { type: 'enum', values: ['split', 'soft', 'wrap'] },
  sep: { type: 'enum', values: ['hyphen', 'dot', 'bar'] },
  width: { type: 'number', min: 8, max: 200, int: true },
};
