// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Stato dello strumento che finisce nel link di condivisione: tipi e valori ammessi (il resto si ignora). */
export const SHARE_SCHEMA: Schema = {
  known: { type: 'enum', values: ['cost-price', 'cost-margin', 'cost-markup', 'price-margin', 'price-markup'] },
  cost: { type: 'string', max: 30 },
  price: { type: 'string', max: 30 },
  margin: { type: 'string', max: 12 },
  markup: { type: 'string', max: 12 },
  vatOn: { type: 'boolean' },
  vatBp: { type: 'enum', values: [2200, 1000, 500, 400] },
  priceGross: { type: 'boolean' },
  target: { type: 'string', max: 12 },
  fixed: { type: 'string', max: 30 },
};
