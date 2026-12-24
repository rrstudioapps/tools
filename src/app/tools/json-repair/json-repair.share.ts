// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo il formato dell'uscita: il testo resta nella pagina. */
export const SHARE_SCHEMA: Schema = {
  indent: { type: 'enum', values: ['pretty', 'compact'] },
};
