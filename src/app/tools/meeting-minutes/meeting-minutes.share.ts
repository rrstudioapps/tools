// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo l'opzione delle firme: mai nomi, argomenti o decisioni. */
export const SHARE_SCHEMA: Schema = {
  signatures: { type: 'boolean' },
};
