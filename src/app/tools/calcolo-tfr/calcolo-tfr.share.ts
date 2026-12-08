// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni nel link di condivisione: i valori scritti dall'utente come testo (retribuzione, date, percentuali). */
export const SHARE_SCHEMA: Schema = {
  ral: { type: 'string', max: 20 },
  hire: { type: 'string', max: 10 },
  end: { type: 'string', max: 10 },
  infl: { type: 'string', max: 10 },
  advance: { type: 'string', max: 20 },
  sub: { type: 'string', max: 10 },
  sep: { type: 'string', max: 10 },
};
