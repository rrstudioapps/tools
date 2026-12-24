// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const ZONE_MODES = ['original', 'local', 'utc'] as const;
export const NEXT_COUNTS = ['5', '10', '25', '50'] as const;

/** Nel link solo impostazioni: mai il calendario né il testo cercato. */
export const SHARE_SCHEMA: Schema = {
  zone: { type: 'enum', values: ZONE_MODES },
  next: { type: 'enum', values: NEXT_COUNTS },
};
