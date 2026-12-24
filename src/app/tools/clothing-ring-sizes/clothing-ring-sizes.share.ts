// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { RING_SYSTEMS, SHOE_SYSTEMS } from './clothing-ring-sizes';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['ring', 'shoes', 'clothing'] },
  ringSystem: { type: 'enum', values: [...RING_SYSTEMS] },
  ringValue: { type: 'string', max: 10 },
  shoeSystem: { type: 'enum', values: [...SHOE_SYSTEMS] },
  shoeValue: { type: 'string', max: 10 },
  gender: { type: 'enum', values: ['women', 'men'] },
  chest: { type: 'string', max: 10 },
  waist: { type: 'string', max: 10 },
  hips: { type: 'string', max: 10 },
};
