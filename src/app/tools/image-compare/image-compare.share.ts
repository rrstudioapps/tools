// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { ALIGNS, VIEWS } from './image-compare';

/** Nel link finiscono solo le impostazioni: mai le immagini né i loro nomi. */
export const SHARE_SCHEMA: Schema = {
  view: { type: 'enum', values: VIEWS },
  align: { type: 'enum', values: ALIGNS },
  threshold: { type: 'number', min: 0, max: 255, int: true },
  position: { type: 'number', min: 0, max: 100, int: true },
  opacity: { type: 'number', min: 0, max: 100, int: true },
};
