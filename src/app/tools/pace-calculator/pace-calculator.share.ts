// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Stato dello strumento che finisce nel link di condivisione: tipi e valori ammessi (il resto si ignora). */
export const SHARE_SCHEMA: Schema = {
  unit: { type: 'enum', values: ['km', 'mi'] },
  mode: { type: 'enum', values: ['distance-time', 'distance-pace', 'time-pace'] },
  preset: { type: 'enum', values: ['5k', '10k', 'half', 'marathon', 'custom'] },
  distance: { type: 'string', max: 12 },
  time: { type: 'string', max: 12 },
  pace: { type: 'string', max: 8 },
};
