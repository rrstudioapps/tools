// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni nel link di condivisione: regole, sitemap indicate e elenco di URL (testi non segreti). */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['robots', 'sitemap'] },
  groups: { type: 'string', max: 6000 },
  sitemaps: { type: 'string', max: 1000 },
  urls: { type: 'string', max: 4000 },
  lastmod: { type: 'string', max: 30 },
  changefreq: { type: 'enum', values: ['', 'always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'] },
  priority: { type: 'string', max: 5 },
};
