// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { FIELDS, SCHEMA_TYPES, type FieldDef } from './schema-org-generator';

export const MAX_PAIRS = 30;
const MAX_TEXT = 500;
const MAX_LONG = 5000;

export const maxLength = (d: FieldDef): number => (d.kind === 'textarea' || d.kind === 'lines' ? MAX_LONG : MAX_TEXT);

/** Tipo, campi di tutti i tipi ed elenchi a coppie (scritti come a1, b1, a2, b2…). */
export const SHARE_SCHEMA: Schema = {
  type: { type: 'enum', values: SCHEMA_TYPES },
  faq: { type: 'strings', maxItems: MAX_PAIRS * 2, maxLength: MAX_LONG },
  crumbs: { type: 'strings', maxItems: MAX_PAIRS * 2, maxLength: MAX_LONG },
  ...Object.fromEntries(Object.values(FIELDS).flat().map((d) => [d.key, { type: 'string' as const, max: maxLength(d) }])),
};
