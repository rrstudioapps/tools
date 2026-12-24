// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { PERIOD_IDS } from './uptime-calculator';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['percent', 'downtime', 'combine', 'budget'] },
  percent: { type: 'string', max: 20 },
  down: { type: 'string', max: 20 },
  unit: { type: 'enum', values: ['s', 'min', 'h', 'd'] },
  period: { type: 'enum', values: PERIOD_IDS },
  services: { type: 'string', max: 2000 },
  topology: { type: 'enum', values: ['series', 'parallel'] },
  days: { type: 'string', max: 10 },
  spent: { type: 'string', max: 20 },
};
