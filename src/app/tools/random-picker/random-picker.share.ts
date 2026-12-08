// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { Schema } from '../../shared/share-state';
import { DICE_SIDES } from './random-picker';

/** Impostazioni nel link di condivisione: l'elenco dei nomi sì, mai estratti, cronologia o risultati (sono casuali). */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['wheel', 'dice', 'coin', 'tombola'] },
  list: { type: 'string', max: 4000 },
  unique: { type: 'boolean' },
  sides: { type: 'enum', values: DICE_SIDES },
  dcount: { type: 'string', max: 3 },
  dmod: { type: 'string', max: 5 },
};
