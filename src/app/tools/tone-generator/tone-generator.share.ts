// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { NOISES, WAVEFORMS } from './tone-generator';

/** Impostazioni del generatore nel link di condivisione (il volume no: chi apre il link parte sempre piano). */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['tone', 'sweep', 'noise'] },
  freq: { type: 'string', max: 12 },
  wave: { type: 'enum', values: WAVEFORMS },
  from: { type: 'string', max: 12 },
  to: { type: 'string', max: 12 },
  sweep: { type: 'string', max: 6 },
  curve: { type: 'enum', values: ['log', 'linear'] },
  noise: { type: 'enum', values: NOISES },
  length: { type: 'string', max: 6 },
};
