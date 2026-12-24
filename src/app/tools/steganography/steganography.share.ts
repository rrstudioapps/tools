// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo la modalità: mai immagine, testo o password. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['hide', 'reveal'] },
};
