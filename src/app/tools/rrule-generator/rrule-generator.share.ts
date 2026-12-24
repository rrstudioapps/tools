// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo regola, inizio, fuso e date escluse (mai il titolo dell'evento). */
export const SHARE_SCHEMA: Schema = {
  rule: { type: 'string', max: 1000 },
  date: { type: 'string', max: 10 },
  time: { type: 'string', max: 8 },
  allDay: { type: 'boolean' },
  zone: { type: 'string', max: 40 },
  ex: { type: 'string', max: 2200 },
};
