// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo misure e risoluzione: mai l'immagine caricata né il suo nome. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['print', 'pixels'] },
  pxW: { type: 'string', max: 12 },
  pxH: { type: 'string', max: 12 },
  sizeW: { type: 'string', max: 12 },
  sizeH: { type: 'string', max: 12 },
  unit: { type: 'enum', values: ['cm', 'mm', 'in'] },
  dpi: { type: 'string', max: 8 },
};
