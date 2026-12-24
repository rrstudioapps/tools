// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Lunghezza massima di un elenco nel link: oltre non viene incluso (mai tagliato a metà). */
export const SHARE_MAX = 2000;

export const SHARE_SCHEMA: Schema = {
  include: { type: 'string', max: SHARE_MAX },
  exclude: { type: 'string', max: SHARE_MAX },
  query: { type: 'string', max: 100 },
  format: { type: 'enum', values: ['cidr', 'range'] },
};
