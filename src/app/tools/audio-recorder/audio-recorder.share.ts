// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni (mai audio né nomi dei dispositivi). */
export const SHARE_SCHEMA: Schema = {
  limit: { type: 'number', min: 1, max: 60, int: true },
  echo: { type: 'boolean' },
  noise: { type: 'boolean' },
  gain: { type: 'boolean' },
};
