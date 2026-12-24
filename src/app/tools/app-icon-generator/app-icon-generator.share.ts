// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { validHexColor } from '../favicon-generator/favicon';
import { FITS, MAX_MARGIN } from './app-icon-generator';

/** Nel link finiscono solo le impostazioni: mai l'immagine o il nome dell'app. */
export const SHARE_SCHEMA: Schema = {
  background: { type: 'string', max: 7, valid: validHexColor },
  transparent: { type: 'boolean' },
  margin: { type: 'number', min: 0, max: MAX_MARGIN, int: true },
  fit: { type: 'enum', values: FITS },
  ios: { type: 'boolean' },
  android: { type: 'boolean' },
  pwa: { type: 'boolean' },
  windows: { type: 'boolean' },
};
