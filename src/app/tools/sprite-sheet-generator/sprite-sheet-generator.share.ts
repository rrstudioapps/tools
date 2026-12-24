// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LAYOUTS, LIMITS, PREFIX_MAX, isValidPrefix, type NumberKey } from './sprite-sheet-generator';

const num = (k: NumberKey) => ({ type: 'number', min: LIMITS[k].min, max: LIMITS[k].max, int: true }) as const;

/** Nel link finiscono solo le impostazioni: mai le immagini. */
export const SHARE_SCHEMA: Schema = {
  layout: { type: 'enum', values: LAYOUTS },
  padding: num('padding'),
  margin: num('margin'),
  columns: num('columns'),
  retina: { type: 'boolean' },
  prefix: { type: 'string', max: PREFIX_MAX, valid: isValidPrefix },
};
