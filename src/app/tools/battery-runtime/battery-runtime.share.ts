// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['runtime', 'powerbank'] },
  amount: { type: 'string', max: 16 },
  unit: { type: 'enum', values: ['mah', 'wh'] },
  voltage: { type: 'string', max: 16 },
  load: { type: 'string', max: 16 },
  loadUnit: { type: 'enum', values: ['w', 'ma'] },
  efficiency: { type: 'string', max: 8 },
  usable: { type: 'string', max: 8 },
  deviceMah: { type: 'string', max: 16 },
  deviceVoltage: { type: 'string', max: 16 },
  chargeEfficiency: { type: 'string', max: 8 },
};
