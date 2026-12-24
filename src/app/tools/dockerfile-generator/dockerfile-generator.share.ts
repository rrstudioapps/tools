// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LANGS } from './dockerfile-generator';

/** Nel link le scelte, mai i comandi di avvio e compilazione: possono contenere password o chiavi. */
export const SHARE_SCHEMA: Schema = {
  lang: { type: 'enum', values: LANGS },
  pm: { type: 'enum', values: ['npm', 'pnpm', 'yarn', 'pip', 'poetry', 'uv', 'maven', 'gradle', 'composer', 'none', ''] },
  version: { type: 'string', max: 128 },
  version2: { type: 'string', max: 128 },
  port: { type: 'string', max: 5 },
  healthcheck: { type: 'boolean' },
  healthPath: { type: 'string', max: 201 },
  staticBuild: { type: 'boolean' },
  dir: { type: 'string', max: 200 },
  spa: { type: 'boolean' },
  publicDir: { type: 'string', max: 200 },
  goPackage: { type: 'string', max: 200 },
};
