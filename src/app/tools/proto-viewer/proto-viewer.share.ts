// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link va solo la ricerca: il file .proto resta sul dispositivo. */
export const SHARE_SCHEMA: Schema = {
  query: { type: 'string', max: 80 },
};
