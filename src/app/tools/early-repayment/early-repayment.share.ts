// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { FieldSpec, Schema } from '../../shared/share-state';

const text: FieldSpec = { type: 'string', max: 30 };

export const SHARE_SCHEMA: Schema = {
  capitalText: text,
  tanText: text,
  monthsText: text,
  paidText: text,
  mode: { type: 'enum', values: ['total', 'payment', 'duration'] },
  amountText: text,
  penaltyText: text,
  feeText: text,
  periodicity: { type: 'enum', values: ['monthly', 'quarterly', 'semiannual'] },
};
