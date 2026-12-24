// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { INGREDIENT_IDS, MAX_RECIPE_CHARS, UNITS } from './cooking-converter';

/** Impostazioni e testo della ricetta che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['convert', 'oven', 'recipe', 'pan'] },
  amount: { type: 'string', max: 20 },
  unit: { type: 'enum', values: UNITS },
  ingredient: { type: 'enum', values: INGREDIENT_IDS },
  density: { type: 'string', max: 10 },
  std: { type: 'enum', values: ['us', 'metric'] },
  temp: { type: 'string', max: 10 },
  tempUnit: { type: 'enum', values: ['c', 'fan', 'f', 'gas'] },
  gas: { type: 'number', min: 0, max: 10, int: true },
  recipe: { type: 'string', max: MAX_RECIPE_CHARS },
  from: { type: 'string', max: 6 },
  to: { type: 'string', max: 6 },
  panFrom: { type: 'enum', values: ['round', 'square', 'rect'] },
  panTo: { type: 'enum', values: ['round', 'square', 'rect'] },
  a1: { type: 'string', max: 8 },
  b1: { type: 'string', max: 8 },
  a2: { type: 'string', max: 8 },
  b2: { type: 'string', max: 8 },
};
