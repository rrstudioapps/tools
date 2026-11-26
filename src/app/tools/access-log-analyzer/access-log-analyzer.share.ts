// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo i filtri e la lunghezza delle classifiche: mai il contenuto del log. */
export const SHARE_SCHEMA: Schema = {
  status: { type: 'string', max: 60 },
  ip: { type: 'string', max: 120 },
  path: { type: 'string', max: 200 },
  topN: { type: 'enum', values: [10, 20, 50] },
};
