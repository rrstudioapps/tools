// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { SHAPES } from './concrete-calculator';

export const TEXT_FIELDS = [
  'length', 'width', 'thickness', 'depth', 'sideA', 'sideB', 'height', 'diameter', 'steps', 'rise', 'tread',
  'count', 'waste', 'bagYield', 'bagKg', 'cement', 'sand', 'gravel', 'dryFactor', 'cementDensity',
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export const SHARE_SCHEMA: Schema = {
  shape: { type: 'enum', values: SHAPES },
  ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, { type: 'string', max: 10 } as const])),
};
