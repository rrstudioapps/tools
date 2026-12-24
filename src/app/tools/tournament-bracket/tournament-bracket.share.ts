// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { FORMATS } from './tournament-bracket';

/** Nel link partecipanti e regole; i risultati inseriti restano nella pagina. */
export const SHARE_SCHEMA: Schema = {
  names: { type: 'string', max: 4000 },
  format: { type: 'enum', values: [...FORMATS] },
  legs: { type: 'number', min: 1, max: 2, int: true },
  win: { type: 'number', min: 2, max: 3, int: true },
};
