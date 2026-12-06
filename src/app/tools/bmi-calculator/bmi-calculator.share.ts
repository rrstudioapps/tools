// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni nel link di condivisione: dati personali inseriti dall'utente, quindi solo se sceglie di copiare il link. */
export const SHARE_SCHEMA: Schema = {
  unit: { type: 'enum', values: ['metric', 'imperial'] },
  weight: { type: 'string', max: 10 },
  height: { type: 'string', max: 10 },
  feet: { type: 'string', max: 3 },
  inches: { type: 'string', max: 6 },
  sex: { type: 'enum', values: ['m', 'f'] },
  age: { type: 'string', max: 3 },
  activity: { type: 'enum', values: ['sedentary', 'light', 'moderate', 'active', 'veryActive'] },
};
