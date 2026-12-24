// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_ROWS, decodeOffer } from './unit-price-comparison';

/** Ogni confezione è una riga compatta (vedi encodeOffer). */
export const SHARE_SCHEMA: Schema = {
  offers: { type: 'strings', maxItems: MAX_ROWS, maxLength: 600, valid: (v) => decodeOffer(v) !== null },
};
