// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { CASES } from './triangle-solver';

/** Nel link: il caso scelto e i tre valori digitati. */
export const SHARE_SCHEMA: Schema = {
  kind: { type: 'enum', values: CASES },
  v1: { type: 'string', max: 30 },
  v2: { type: 'string', max: 30 },
  v3: { type: 'string', max: 30 },
};
