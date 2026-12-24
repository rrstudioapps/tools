// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo l'aspetto: patch e testi possono contenere codice riservato. */
export const SHARE_SCHEMA: Schema = {
  view: { type: 'enum', values: ['split', 'unified'] },
  reverse: { type: 'boolean' },
};
