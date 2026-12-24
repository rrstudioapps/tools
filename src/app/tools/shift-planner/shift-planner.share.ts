// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_REST, MODES } from './shift-planner';

/** Nel link solo le impostazioni: nomi delle persone e turni restano fuori. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: MODES },
  rest: { type: 'number', min: 0, max: MAX_REST },
};
