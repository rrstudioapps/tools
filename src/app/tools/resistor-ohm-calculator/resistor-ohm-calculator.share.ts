// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { COLORS } from './resistor-ohm-calculator';

export const MODES = ['colors', 'reverse', 'smd', 'ohm', 'combine', 'divider', 'series', 'led'] as const;
export type Mode = (typeof MODES)[number];

const text = { type: 'string', max: 20 } as const;

/** Impostazioni e valori digitati, nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: MODES },
  count: { type: 'enum', values: [4, 5, 6] },
  bands: { type: 'strings', maxItems: 6, maxLength: 6, valid: (v) => (COLORS as readonly string[]).includes(v) },
  value: text,
  tolerance: { type: 'enum', values: COLORS },
  tempco: { type: 'enum', values: COLORS },
  smd: { type: 'string', max: 6 },
  v: text,
  i: text,
  r: text,
  p: text,
  list: { type: 'string', max: 1500 },
  vin: text,
  r1: text,
  r2: text,
  target: text,
  series: { type: 'enum', values: ['E12', 'E24', 'E96'] },
  supply: text,
  forward: text,
  current: text,
  leds: { type: 'string', max: 3 },
};
