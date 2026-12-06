// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo la modalità e il testo alternativo degli snippet: mai immagini né Base64. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['encode', 'decode'] },
  alt: { type: 'string', max: 80 },
};
