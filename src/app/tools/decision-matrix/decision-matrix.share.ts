// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './decision-matrix';

const options = LIMITS.options[1];
const criteria = LIMITS.criteria[1];

/** Tutta la matrice come liste di testi (vedi toShare/fromShare). */
export const SHARE_SCHEMA: Schema = {
  options: { type: 'strings', maxItems: options, maxLength: LIMITS.name },
  names: { type: 'strings', maxItems: criteria, maxLength: LIMITS.name },
  weights: { type: 'strings', maxItems: criteria, maxLength: 10 },
  lower: { type: 'strings', maxItems: criteria, maxLength: 1 },
  scores: { type: 'strings', maxItems: options * criteria, maxLength: 10 },
};
