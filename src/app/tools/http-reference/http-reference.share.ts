// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link c'è solo il termine cercato. */
export const SHARE_SCHEMA: Schema = {
  q: { type: 'string', max: 80 },
};
