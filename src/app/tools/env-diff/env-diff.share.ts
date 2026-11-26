// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni: mai i file né i valori. */
export const SHARE_SCHEMA: Schema = {
  mask: { type: 'boolean' },
  ignoreWs: { type: 'boolean' },
  showSame: { type: 'boolean' },
};
