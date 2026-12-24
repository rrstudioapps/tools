// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { DISTANCE_UNITS, SPEED_UNITS } from './speed-distance-time';

export const MODES = ['speed', 'distance', 'time', 'stages'] as const;
export type Mode = (typeof MODES)[number];
export const MAX_STAGES = 20;
export const TEXT_FIELDS = ['distance', 'speed', 'hours', 'minutes', 'seconds', 'departure'] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** Ogni tappa è «distanza;velocità;sosta in minuti». */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: MODES },
  distanceUnit: { type: 'enum', values: Object.keys(DISTANCE_UNITS) },
  speedUnit: { type: 'enum', values: SPEED_UNITS },
  stages: { type: 'strings', maxItems: MAX_STAGES, maxLength: 40 },
  ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, { type: 'string', max: 10 } as const])),
};
