// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { COLOR_NAMES, FORMATS, LIMITS, ORIENTATIONS, PAPER_TYPES } from './printable-paper';

/** Il link conserva tutte le impostazioni del foglio: non contiene dati personali. */
export const SHARE_SCHEMA: Schema = {
  type: { type: 'enum', values: PAPER_TYPES },
  format: { type: 'enum', values: FORMATS },
  orientation: { type: 'enum', values: ORIENTATIONS },
  color: { type: 'enum', values: COLOR_NAMES },
  weight: { type: 'number', min: LIMITS.weight[0], max: LIMITS.weight[1] },
  margin: { type: 'number', min: LIMITS.margin[0], max: LIMITS.margin[1] },
  spacing: { type: 'number', min: LIMITS.spacing[0], max: LIMITS.spacing[1] },
  pages: { type: 'number', min: LIMITS.pages[0], max: LIMITS.pages[1], int: true },
};
