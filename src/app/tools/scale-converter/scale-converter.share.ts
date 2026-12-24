// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { FieldSpec, Schema } from '../../shared/share-state';
import { unitsOf } from './scale-converter';

const text: FieldSpec = { type: 'string', max: 30 };
const length: FieldSpec = { type: 'enum', values: unitsOf('length') };
// '' = unità predefinita per la grandezza
const unit: FieldSpec = { type: 'string', max: 5 };

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['convert', 'find'] },
  dimension: { type: 'enum', values: ['length', 'area', 'volume'] },
  direction: { type: 'enum', values: ['toScale', 'toReal'] },
  scaleText: text,
  valueText: text,
  fromUnit: unit,
  toUnit: unit,
  realText: text,
  realUnit: length,
  modelText: text,
  modelUnit: length,
};
