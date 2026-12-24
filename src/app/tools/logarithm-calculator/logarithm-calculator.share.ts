// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

const text = { type: 'string', max: 30 } as const;

/** Nel link: scheda, opzioni e valori digitati. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['log', 'antilog', 'rules', 'db', 'ph'] },
  rule: { type: 'enum', values: ['product', 'quotient', 'power', 'root'] },
  kind: { type: 'enum', values: ['power', 'amplitude'] },
  dir: { type: 'enum', values: ['toDb', 'fromDb'] },
  from: { type: 'enum', values: ['h', 'ph', 'oh', 'poh'] },
  base: text,
  x: text,
  y: text,
  m: text,
  n: text,
  value: text,
  ref: text,
  db: text,
  h: text,
  ph: text,
  oh: text,
  poh: text,
};
