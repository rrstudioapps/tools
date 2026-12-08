// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { ATECO_GROUPS } from './calcolo-forfettario';

/** Impostazioni nel link di condivisione: fatturato, gruppo, aliquote e gestione contributiva scelti dall'utente. */
export const SHARE_SCHEMA: Schema = {
  turnover: { type: 'string', max: 20 },
  group: { type: 'enum', values: [...ATECO_GROUPS.map((g) => g.id), 'custom'] },
  coeff: { type: 'string', max: 10 },
  tax: { type: 'string', max: 10 },
  kind: { type: 'enum', values: ['separata', 'artcomm'] },
  inps: { type: 'string', max: 10 },
  reduction: { type: 'boolean' },
};
