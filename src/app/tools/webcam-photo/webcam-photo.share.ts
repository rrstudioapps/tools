// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo impostazioni (formato, qualità, timer, specchio): mai foto né dispositivi. */
export const SHARE_SCHEMA: Schema = {
  format: { type: 'enum', values: ['png', 'jpg', 'webp'] },
  quality: { type: 'number', min: 10, max: 100, int: true },
  timer: { type: 'enum', values: [0, 3, 5, 10] },
  mirror: { type: 'boolean' },
};
