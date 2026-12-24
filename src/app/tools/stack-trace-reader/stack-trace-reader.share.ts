// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link vanno solo prefissi e preferenze: la stack trace resta sul dispositivo. */
export const SHARE_SCHEMA: Schema = {
  own: { type: 'string', max: 500 },
  library: { type: 'string', max: 500 },
  group: { type: 'boolean' },
};
