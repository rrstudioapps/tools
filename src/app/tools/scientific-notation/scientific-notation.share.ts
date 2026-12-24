// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni e numeri scritti dall'utente nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['convert', 'calc'] },
  value: { type: 'string', max: 200 },
  b: { type: 'string', max: 200 },
  op: { type: 'enum', values: ['add', 'sub', 'mul', 'div'] },
  sig: { type: 'string', max: 3 },
  unit: { type: 'string', max: 10 },
};
