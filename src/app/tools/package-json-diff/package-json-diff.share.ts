// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo il filtro: i file possono contenere nomi di pacchetti e registri privati. */
export const SHARE_SCHEMA: Schema = {
  breaking: { type: 'boolean' },
};
