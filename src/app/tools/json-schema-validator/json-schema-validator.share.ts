// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo le opzioni: schema e documento restano nella pagina. */
export const SHARE_SCHEMA: Schema = {
  draft: { type: 'enum', values: ['auto', '07', '2020'] },
  formats: { type: 'boolean' },
};
