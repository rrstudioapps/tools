// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_INPUT } from './fraction-calculator';

/** Stato dello strumento che finisce nel link di condivisione: modo, operandi e operazione. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['op', 'convert'] },
  a: { type: 'string', max: MAX_INPUT },
  op: { type: 'enum', values: ['add', 'sub', 'mul', 'div'] },
  b: { type: 'string', max: MAX_INPUT },
  x: { type: 'string', max: MAX_INPUT },
};
