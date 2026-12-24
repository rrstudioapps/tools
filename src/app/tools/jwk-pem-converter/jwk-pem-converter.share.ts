// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link vanno solo le chiavi pubbliche, riscritte dallo strumento (mai il testo incollato). */
export const SHARE_SCHEMA: Schema = {
  keys: { type: 'string', max: 6000 },
  kid: { type: 'boolean' },
};
