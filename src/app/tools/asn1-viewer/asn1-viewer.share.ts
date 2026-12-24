// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo le opzioni, mai il contenuto (può essere una chiave privata). */
export const SHARE_SCHEMA: Schema = {
  deep: { type: 'boolean' },
};
