// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LED_COLORS } from './led-resistor';

/** Impostazioni del circuito che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  supply: { type: 'string', max: 16 },
  color: { type: 'enum', values: LED_COLORS },
  forward: { type: 'string', max: 16 },
  current: { type: 'string', max: 16 },
  series: { type: 'string', max: 4 },
  parallel: { type: 'string', max: 4 },
  eseries: { type: 'enum', values: ['E12', 'E24'] },
};
