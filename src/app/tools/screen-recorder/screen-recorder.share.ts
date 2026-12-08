// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni (mai video né audio). */
export const SHARE_SCHEMA: Schema = {
  limit: { type: 'number', min: 1, max: 60, int: true },
  system: { type: 'boolean' },
  mic: { type: 'boolean' },
};
