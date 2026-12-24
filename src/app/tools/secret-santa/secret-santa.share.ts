// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './secret-santa';

/** Nel link di condivisione solo l'elenco, le esclusioni e il messaggio: mai il risultato del sorteggio. */
export const SHARE_SCHEMA: Schema = {
  names: { type: 'string', max: LIMITS.names },
  rules: { type: 'string', max: LIMITS.rules },
  note: { type: 'string', max: LIMITS.note },
};
