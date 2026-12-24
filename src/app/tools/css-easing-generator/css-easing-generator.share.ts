// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { BOUNCE_LIMITS, SPRING_LIMITS, Y_MAX, Y_MIN } from './css-easing-generator';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['bezier', 'spring', 'bounce'] },
  x1: { type: 'number', min: 0, max: 1 },
  y1: { type: 'number', min: Y_MIN, max: Y_MAX },
  x2: { type: 'number', min: 0, max: 1 },
  y2: { type: 'number', min: Y_MIN, max: Y_MAX },
  duration: { type: 'number', min: 50, max: 10000, int: true },
  stiffness: { type: 'number', min: SPRING_LIMITS.stiffness[0], max: SPRING_LIMITS.stiffness[1] },
  damping: { type: 'number', min: SPRING_LIMITS.damping[0], max: SPRING_LIMITS.damping[1] },
  mass: { type: 'number', min: SPRING_LIMITS.mass[0], max: SPRING_LIMITS.mass[1] },
  bounces: { type: 'number', min: BOUNCE_LIMITS.bounces[0], max: BOUNCE_LIMITS.bounces[1], int: true },
  elasticity: { type: 'number', min: BOUNCE_LIMITS.elasticity[0], max: BOUNCE_LIMITS.elasticity[1] },
};
