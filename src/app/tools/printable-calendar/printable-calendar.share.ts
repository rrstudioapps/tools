// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { FORMATS, MAX_YEAR, MIN_YEAR, ORIENTATIONS, SCOPES, WEEK_STARTS } from './printable-calendar';

/** Nel link solo impostazioni: gli eventi scritti dall'utente restano fuori. */
export const SHARE_SCHEMA: Schema = {
  scope: { type: 'enum', values: SCOPES },
  year: { type: 'number', min: MIN_YEAR, max: MAX_YEAR, int: true },
  month: { type: 'number', min: 1, max: 12, int: true },
  weekStart: { type: 'enum', values: WEEK_STARTS },
  weekNumbers: { type: 'boolean' },
  holidays: { type: 'boolean' },
  format: { type: 'enum', values: FORMATS },
  orientation: { type: 'enum', values: ORIENTATIONS },
};
