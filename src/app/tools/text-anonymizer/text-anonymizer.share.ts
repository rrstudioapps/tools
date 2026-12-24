// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { KINDS } from './text-anonymizer';

/** Solo i tipi di dato scelti: mai il testo, le parole (spesso sono nomi) o la mappa. */
export const SHARE_SCHEMA: Schema = {
  kinds: { type: 'strings', maxItems: KINDS.length, maxLength: 10, valid: (v) => (KINDS as readonly string[]).includes(v) },
};
