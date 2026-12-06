// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni nel link di condivisione (mai gli ID generati: sono casuali, chi apre il link ne genera di nuovi). */
export const SHARE_SCHEMA: Schema = {
  preset: { type: 'enum', values: ['urlsafe', 'numbers', 'hex', 'alnum', 'unambiguous', 'base58', 'custom'] },
  custom: { type: 'string', max: 256 },
  length: { type: 'string', max: 3 },
  count: { type: 'string', max: 4 },
  population: { type: 'string', max: 24 },
};
