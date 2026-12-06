// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Impostazioni nel link di condivisione: colore base, nome della palette, spazio colore e formato di esportazione. */
export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: 64 },
  name: { type: 'string', max: 40 },
  space: { type: 'enum', values: ['oklch', 'hsl'] },
  exportAs: { type: 'enum', values: ['css', 'json', 'tailwind', 'tailwind4'] },
};
