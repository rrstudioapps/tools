// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { SIZE_UNITS, SPEED_UNITS } from './download-time';

export const SHARE_SCHEMA: Schema = {
  size: { type: 'string', max: 30 },
  sizeUnit: { type: 'enum', values: SIZE_UNITS },
  speed: { type: 'string', max: 30 },
  speedUnit: { type: 'enum', values: SPEED_UNITS },
  overhead: { type: 'string', max: 10 },
};
