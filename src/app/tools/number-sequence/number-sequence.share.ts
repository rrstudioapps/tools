// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { KINDS } from './number-sequence';

/** Nel link di condivisione: i campi e la lingua in cui sono scritti (cambia il ruolo della virgola). */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['recognize', 'generate'] },
  input: { type: 'string', max: 2000 },
  kind: { type: 'enum', values: KINDS },
  first: { type: 'string', max: 30 },
  step: { type: 'string', max: 30 },
  n: { type: 'string', max: 19 },
  lang: { type: 'enum', values: ['it', 'en'] },
};
