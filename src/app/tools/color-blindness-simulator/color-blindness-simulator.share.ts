// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo palette e impostazioni: le immagini non finiscono mai nel link. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['palette', 'image'] },
  colors: { type: 'string', max: 2000 },
  type: { type: 'enum', values: ['protan', 'deutan', 'tritan', 'achroma'] },
};
