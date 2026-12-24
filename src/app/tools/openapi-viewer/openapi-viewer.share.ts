// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo la ricerca: il documento può contenere indirizzi interni o chiavi di esempio. */
export const SHARE_SCHEMA: Schema = {
  query: { type: 'string', max: 200 },
};
