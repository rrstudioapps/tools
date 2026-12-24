// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Data scelta, sistema di numerazione e settimana cercata. */
export const SHARE_SCHEMA: Schema = {
  date: { type: 'string', max: 10 },
  system: { type: 'enum', values: ['iso', 'us'] },
  year: { type: 'string', max: 4 },
  week: { type: 'string', max: 2 },
};
