// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link: scheda, pattern, intervallo, elenchi di percorsi/versioni (testi non segreti) e opzioni. */
export const SHARE_SCHEMA: Schema = {
  tab: { type: 'enum', values: ['glob', 'semver'] },
  pattern: { type: 'string', max: 300 },
  paths: { type: 'string', max: 4000 },
  dot: { type: 'boolean' },
  nocase: { type: 'boolean' },
  gitignore: { type: 'boolean' },
  range: { type: 'string', max: 500 },
  versions: { type: 'string', max: 4000 },
  prerelease: { type: 'boolean' },
};
