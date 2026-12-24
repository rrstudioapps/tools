// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Matrici e operazione nel link; `dec` è la lingua in cui sono state scritte (decide il ruolo della virgola). */
export const SHARE_SCHEMA: Schema = {
  a: { type: 'string', max: 1500 },
  b: { type: 'string', max: 1500 },
  op: { type: 'enum', values: ['add', 'sub', 'mul', 'transpose', 'det', 'inverse', 'rank', 'rref', 'power'] },
  exp: { type: 'string', max: 4 },
  format: { type: 'enum', values: ['fraction', 'decimal'] },
  dec: { type: 'enum', values: ['it', 'en'] },
};
