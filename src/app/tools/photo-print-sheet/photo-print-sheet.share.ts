// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { GUIDES, PHOTO_PRESETS, SHEET_IDS } from './photo-print-sheet';

/** Nel link solo le impostazioni del foglio: mai la foto né il ritaglio. */
export const SHARE_SCHEMA: Schema = {
  preset: { type: 'enum', values: PHOTO_PRESETS },
  sheet: { type: 'enum', values: SHEET_IDS },
  guides: { type: 'enum', values: GUIDES },
  width: { type: 'string', max: 8 },
  height: { type: 'string', max: 8 },
  margin: { type: 'string', max: 8 },
  gap: { type: 'string', max: 8 },
  count: { type: 'string', max: 4 },
};
