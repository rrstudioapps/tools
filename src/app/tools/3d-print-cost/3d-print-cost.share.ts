// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MATERIALS } from './3d-print-cost';

export const TEXT_FIELDS = [
  'amount', 'spool', 'density', 'waste', 'hours', 'mins', 'power', 'energy', 'printer', 'life', 'other', 'markup', 'copies',
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** Impostazioni che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  basis: { type: 'enum', values: ['weight', 'length'] },
  material: { type: 'enum', values: [...Object.keys(MATERIALS), 'custom'] },
  diameter: { type: 'enum', values: ['1.75', '2.85'] },
  ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, { type: 'string', max: 10 } as const])),
};
