// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo impostazioni non personali: mai emittente, cliente, righe, IBAN o note. */
export const SHARE_SCHEMA: Schema = {
  type: { type: 'enum', values: ['invoice', 'quote', 'receipt'] },
  currency: { type: 'enum', values: ['EUR', 'USD', 'GBP', 'CHF'] },
  vat: { type: 'string', max: 6, chars: '0123456789.,' },
};
