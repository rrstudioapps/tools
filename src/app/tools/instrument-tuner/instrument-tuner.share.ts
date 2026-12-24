// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { A4_MAX, A4_MIN, INSTRUMENTS } from './instrument-tuner';

/** Impostazioni che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  instrument: { type: 'enum', values: INSTRUMENTS },
  a4: { type: 'number', min: A4_MIN, max: A4_MAX, int: true },
};
