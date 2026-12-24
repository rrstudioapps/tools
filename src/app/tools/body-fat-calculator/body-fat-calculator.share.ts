// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Misure nel link di condivisione: dati personali, quindi solo se l'utente sceglie di copiare il link. */
export const SHARE_SCHEMA: Schema = {
  unit: { type: 'enum', values: ['metric', 'imperial'] },
  sex: { type: 'enum', values: ['m', 'f'] },
  height: { type: 'string', max: 8 },
  feet: { type: 'string', max: 3 },
  inches: { type: 'string', max: 6 },
  neck: { type: 'string', max: 8 },
  waist: { type: 'string', max: 8 },
  hip: { type: 'string', max: 8 },
  weight: { type: 'string', max: 8 },
};
