// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { EPC_VERSIONS } from './qr-bonifico';

/** Nel link i dati della richiesta di pagamento, quelli che finiscono comunque nel QR. */
export const SHARE_SCHEMA: Schema = {
  version: { type: 'enum', values: EPC_VERSIONS },
  name: { type: 'string', max: 70 },
  iban: { type: 'string', max: 50 },
  bic: { type: 'string', max: 15 },
  amount: { type: 'string', max: 20 },
  purpose: { type: 'string', max: 4 },
  text: { type: 'string', max: 140 },
};
