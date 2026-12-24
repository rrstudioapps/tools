// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni nel link di condivisione: l'elenco lingua-URL e la scheda scelta (mai la sitemap incollata). */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['generate', 'check'] },
  text: { type: 'string', max: 5000 },
  format: { type: 'enum', values: ['html', 'header', 'sitemap'] },
};
