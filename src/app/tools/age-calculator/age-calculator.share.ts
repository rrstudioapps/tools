// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/**
 * Stato dello strumento che finisce nel link di condivisione. Le date di nascita NON ci sono mai: sono dati
 * personali. Restano solo la scelta di confrontare due persone e la data di riferimento.
 */
export const SHARE_SCHEMA: Schema = {
  compare: { type: 'boolean' },
  ref: { type: 'string', max: 10, chars: '0123456789-' },
};
