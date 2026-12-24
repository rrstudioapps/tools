// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { VIEWS } from './gantt-chart';

/** Nel link solo le impostazioni: nomi delle attività e date restano fuori. */
export const SHARE_SCHEMA: Schema = {
  view: { type: 'enum', values: VIEWS },
  workdays: { type: 'boolean' },
};
