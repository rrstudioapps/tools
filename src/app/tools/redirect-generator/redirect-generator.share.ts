// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni nel link di condivisione: elenco dei redirect e opzioni. */
export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: 5000 },
  target: { type: 'enum', values: ['apache', 'nginx', 'cloudflare', 'netlify'] },
  code: { type: 'enum', values: [301, 302, 307, 308] },
  site: { type: 'string', max: 200 },
  flatten: { type: 'boolean' },
};
