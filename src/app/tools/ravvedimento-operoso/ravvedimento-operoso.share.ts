// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { RAV_TIER_CHOICES } from './ravvedimento-operoso';

/** Stato dello strumento che finisce nel link di condivisione (importi, date e tassi: nessun dato segreto). */
export const SHARE_SCHEMA: Schema = {
  amountText: { type: 'string', max: 30 },
  dueText: { type: 'string', max: 10 },
  payText: { type: 'string', max: 10 },
  choice: { type: 'enum', values: RAV_TIER_CHOICES },
  customText: { type: 'string', max: 10 },
  /** Un periodo per voce: «aaaa-mm-gg|tasso» (la data del primo periodo è vuota). */
  periods: { type: 'strings', maxItems: 20, maxLength: 30 },
};
