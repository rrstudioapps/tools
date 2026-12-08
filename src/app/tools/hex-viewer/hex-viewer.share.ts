// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni di visualizzazione e ricerca: mai il file né il suo contenuto. */
export const SHARE_SCHEMA: Schema = {
  searchKind: { type: 'enum', values: ['hex', 'text'] },
  ignoreCase: { type: 'boolean' },
  upper: { type: 'boolean' },
};
