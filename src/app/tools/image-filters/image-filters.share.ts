// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { FILTER_KEYS, LIMITS } from './image-filters';

/** Nel link finiscono solo i valori dei cursori e il formato: mai le immagini. */
export const SHARE_SCHEMA: Schema = {
  ...Object.fromEntries(FILTER_KEYS.map((k) => [k, { type: 'number', min: LIMITS[k].min, max: LIMITS[k].max, int: true } as const])),
  format: { type: 'enum', values: ['original', 'png', 'jpeg', 'webp'] },
  quality: { type: 'number', min: 10, max: 100, int: true },
};
