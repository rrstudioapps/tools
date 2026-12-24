// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** La policy del costruttore e quella da analizzare; il codice di cui calcolare l'hash resta fuori. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['build', 'analyze', 'hash'] },
  policy: { type: 'string', max: 20000 },
  input: { type: 'string', max: 20000 },
  format: { type: 'enum', values: ['header', 'meta', 'nginx', 'apache'] },
  reportOnly: { type: 'boolean' },
};
