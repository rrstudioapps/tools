// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Stato dello strumento che finisce nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['heart', 'rm'] },
  ageText: { type: 'string', max: 10 },
  maxText: { type: 'string', max: 10 },
  restText: { type: 'string', max: 10 },
  formula: { type: 'enum', values: ['tanaka', 'fox'] },
  method: { type: 'enum', values: ['max', 'karvonen'] },
  weightText: { type: 'string', max: 10 },
  repsText: { type: 'string', max: 10 },
  unit: { type: 'enum', values: ['kg', 'lb'] },
  rmFormula: { type: 'enum', values: ['avg', 'epley', 'brzycki'] },
  step: { type: 'enum', values: [0.5, 1, 2.5, 5] },
};
