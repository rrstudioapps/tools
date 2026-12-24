// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { SECTIONS, TEMPLATES } from './cv-builder';

/** Nel link solo modello e ordine delle sezioni: nessun dato personale, mai la foto. */
export const SHARE_SCHEMA: Schema = {
  template: { type: 'enum', values: TEMPLATES },
  order: { type: 'strings', maxItems: SECTIONS.length, maxLength: 20, valid: (v) => (SECTIONS as readonly string[]).includes(v) },
};
