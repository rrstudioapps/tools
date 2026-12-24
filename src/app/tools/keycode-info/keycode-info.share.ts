// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo l'impostazione; i tasti premuti non vengono mai salvati. */
export const SHARE_SCHEMA: Schema = {
  block: { type: 'boolean' },
};
