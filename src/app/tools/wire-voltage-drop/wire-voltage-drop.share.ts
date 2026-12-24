// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const TEXT_FIELDS = ['length', 'current', 'voltage', 'section', 'temperature', 'cosPhi', 'reactance', 'maxDropPct'] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** Impostazioni che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  system: { type: 'enum', values: ['dc', 'single', 'three'] },
  material: { type: 'enum', values: ['cu', 'al'] },
  ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, { type: 'string', max: 10 } as const])),
};
