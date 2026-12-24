// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_ROWS, decodeDevice } from './electricity-cost';

/** Prezzo al kWh e una riga compatta per apparecchio (vedi encodeDevice). */
export const SHARE_SCHEMA: Schema = {
  price: { type: 'string', max: 20 },
  devices: { type: 'strings', maxItems: MAX_ROWS, maxLength: 500, valid: (v) => decodeDevice(v) !== null },
};
