// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { CURRENCIES } from '../invoice-generator/invoice-generator';

/** Nel link solo il tipo di documento e la valuta: mai nomi, importi, causali o voci. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['receipt', 'expenses'] },
  currency: { type: 'enum', values: CURRENCIES },
};
