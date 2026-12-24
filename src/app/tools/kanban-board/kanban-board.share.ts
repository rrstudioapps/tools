// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './kanban-board';

/** La bacheca intera, nello stesso formato del file JSON. */
export const SHARE_SCHEMA: Schema = {
  board: { type: 'string', max: LIMITS.link },
};
