// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { isHexColor } from './photo-collage';

/** Solo le impostazioni del collage: mai le foto. */
export const SHARE_SCHEMA: Schema = {
  layout: { type: 'enum', values: ['grid', 'rows', 'cols', 'main-left', 'main-top'] },
  ratio: { type: 'enum', values: ['1:1', '4:5', '16:9', '9:16', 'a4'] },
  gap: { type: 'number', min: 0, max: 10, int: true },
  radius: { type: 'number', min: 0, max: 25, int: true },
  bg: { type: 'string', max: 7, valid: isHexColor },
  fit: { type: 'enum', values: ['fill', 'contain'] },
  format: { type: 'enum', values: ['png', 'jpeg', 'webp'] },
  quality: { type: 'number', min: 10, max: 100, int: true },
  side: { type: 'number', min: 256, max: 4096, int: true },
};
