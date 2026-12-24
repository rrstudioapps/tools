// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { FLOW_UNITS, LENGTH_UNITS, SHAPES } from './tank-volume';

export const TEXT_FIELDS = ['length', 'width', 'height', 'diameter', 'bottom', 'top', 'shallow', 'deep', 'level', 'flow'] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export const SHARE_SCHEMA: Schema = {
  shape: { type: 'enum', values: SHAPES },
  unit: { type: 'enum', values: Object.keys(LENGTH_UNITS) },
  flowUnit: { type: 'enum', values: Object.keys(FLOW_UNITS) },
  ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, { type: 'string', max: 10 } as const])),
};
