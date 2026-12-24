// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link: l'indirizzo scritto e le impostazioni (mai gli indirizzi generati, che sono casuali). */
export const SHARE_SCHEMA: Schema = {
  input: { type: 'string', max: 40 },
  upper: { type: 'boolean' },
  kind: { type: 'enum', values: ['aai', 'any'] },
  format: { type: 'enum', values: ['colon', 'hyphen', 'dot', 'bare'] },
  prefix: { type: 'string', max: 20 },
  count: { type: 'string', max: 3 },
};
