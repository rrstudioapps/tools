// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_EXAMS, ROUNDINGS } from './media-voti-laurea';

/** Stato dello strumento che finisce nel link di condivisione: voti e CFU inseriti, impostazioni del simulatore. */
export const SHARE_SCHEMA: Schema = {
  lodeText: { type: 'enum', values: ['30', '33'] },
  /** Un esame per voce: «voto|lode(0/1)|cfu». */
  rows: { type: 'strings', maxItems: MAX_EXAMS, maxLength: 24 },
  commissionText: { type: 'string', max: 10 },
  bonusText: { type: 'string', max: 10 },
  rounding: { type: 'enum', values: ROUNDINGS },
  targetText: { type: 'string', max: 10 },
  remainingText: { type: 'string', max: 10 },
};
