// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { CHECK_IDS } from './checksum-calculator';

/** Impostazioni e testo da controllare. Il numero delle cifre di controllo resta fuori: può essere una carta. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['sum', 'digit'] },
  format: { type: 'enum', values: ['text', 'hex'] },
  text: { type: 'string', max: 4000 },
  algo: { type: 'enum', values: [...CHECK_IDS] },
};
