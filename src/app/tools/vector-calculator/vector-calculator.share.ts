// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link di condivisione: i testi dei vettori e la lingua in cui sono scritti (cambia il ruolo della virgola). */
export const SHARE_SCHEMA: Schema = {
  a: { type: 'string', max: 400 },
  b: { type: 'string', max: 400 },
  c: { type: 'string', max: 400 },
  lang: { type: 'enum', values: ['it', 'en'] },
};
