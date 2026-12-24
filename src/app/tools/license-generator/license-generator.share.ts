// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LICENSE_IDS } from './license-generator';

/** Licenza scelta e dati da inserire nel testo (nessun dato riservato). */
export const SHARE_SCHEMA: Schema = {
  license: { type: 'enum', values: [...LICENSE_IDS] },
  year: { type: 'string', max: 40 },
  holder: { type: 'string', max: 200 },
  project: { type: 'string', max: 200 },
  orLater: { type: 'boolean' },
};
