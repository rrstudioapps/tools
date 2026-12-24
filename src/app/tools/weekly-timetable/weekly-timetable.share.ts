// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_WEEKS } from './weekly-timetable';

/** Nel link solo le impostazioni: materie, docenti, aule e titolo restano fuori. */
export const SHARE_SCHEMA: Schema = {
  days: { type: 'string', max: 7, chars: '0123456' },
  weeks: { type: 'number', min: 1, max: MAX_WEEKS, int: true },
};
