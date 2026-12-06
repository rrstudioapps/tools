// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni finiscono nel link: mai le immagini. */
export const SHARE_SCHEMA: Schema = {
  rot: { type: 'enum', values: [0, 90, 180, 270] },
  mirror: { type: 'boolean' },
  fmt: { type: 'enum', values: ['original', 'jpeg', 'webp', 'png', 'avif'] },
  q: { type: 'number', min: 1, max: 100, int: true },
  bg: { type: 'string', max: 7, chars: '#0123456789abcdefABCDEF' },
};
