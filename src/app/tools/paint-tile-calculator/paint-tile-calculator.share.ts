// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const MAX_OPENINGS = 20;
export const TEXT_FIELDS = [
  'length', 'width', 'height', 'coats', 'yield', 'can',
  'area', 'tileW', 'tileH', 'joint', 'thickness', 'waste', 'perBox', 'price',
  'rollW', 'rollL', 'repeat', 'trim',
  'barWaste', 'bar',
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** Impostazioni che finiscono nel link di condivisione; ogni apertura è «larghezza;altezza;numero;porta». */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['paint', 'tiles', 'wallpaper', 'skirting'] },
  ceiling: { type: 'boolean' },
  openings: { type: 'strings', maxItems: MAX_OPENINGS, maxLength: 40 },
  ...Object.fromEntries(TEXT_FIELDS.map((f) => [f, { type: 'string', max: 10 } as const])),
};
