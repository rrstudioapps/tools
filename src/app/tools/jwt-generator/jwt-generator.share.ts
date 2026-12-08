// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo algoritmo, header, payload e durata rapida: mai il segreto né le chiavi. */
export const SHARE_SCHEMA: Schema = {
  alg: { type: 'enum', values: ['HS256', 'HS384', 'HS512', 'RS256', 'ES256'] },
  header: { type: 'string', max: 2000 },
  payload: { type: 'string', max: 2000 },
  offset: { type: 'number', min: 1, max: 100000, int: true },
  unit: { type: 'enum', values: ['minutes', 'hours', 'days'] },
};
