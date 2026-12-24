// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LANGUAGES, OPERATIONS } from './bit-flags';

/** Impostazioni nel link di condivisione: definizioni, valori e scelte. */
export const SHARE_SCHEMA: Schema = {
  width: { type: 'enum', values: ['8', '16', '32', '64'] },
  defs: { type: 'string', max: 4000 },
  value: { type: 'string', max: 90 },
  op: { type: 'enum', values: [...OPERATIONS] },
  operand: { type: 'string', max: 90 },
  language: { type: 'enum', values: [...LANGUAGES] },
};
