// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Stato dello strumento che finisce nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['monthly', 'time'] },
  targetText: { type: 'string', max: 20 },
  initialText: { type: 'string', max: 20 },
  rateText: { type: 'string', max: 10 },
  durationText: { type: 'string', max: 10 },
  unit: { type: 'enum', values: ['months', 'years'] },
  monthlyText: { type: 'string', max: 20 },
};
