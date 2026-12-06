// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le opzioni nel link di condivisione: il JSON incollato può contenere dati personali e non viaggia mai. */
export const SHARE_SCHEMA: Schema = {
  rootName: { type: 'string', max: 60 },
  style: { type: 'enum', values: ['interface', 'type'] },
  objects: { type: 'enum', values: ['merge', 'union'] },
  optional: { type: 'boolean' },
  readonly: { type: 'boolean' },
  exported: { type: 'boolean' },
  nullable: { type: 'boolean' },
};
