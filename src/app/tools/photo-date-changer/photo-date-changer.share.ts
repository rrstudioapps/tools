// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { OFFSETS } from './photo-date-changer';

/** Solo le impostazioni: mai foto, nomi dei file o date. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['set', 'shift', 'name'] },
  sign: { type: 'enum', values: ['plus', 'minus'] },
  days: { type: 'number', min: 0, max: 36500, int: true },
  hours: { type: 'number', min: 0, max: 9999, int: true },
  minutes: { type: 'number', min: 0, max: 9999, int: true },
  offset: { type: 'enum', values: ['keep', ...OFFSETS] },
  time: { type: 'string', max: 8, chars: '0123456789:' },
};
