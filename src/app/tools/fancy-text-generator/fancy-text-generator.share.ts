// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo il testo breve (max 200 caratteri): oltre, il link non lo contiene. */
export const FANCY_SHARE_MAX = 200;

export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: FANCY_SHARE_MAX },
};
