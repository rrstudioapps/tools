// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { VARIANTS } from './base-n-encoder';

/** Impostazioni nel link di condivisione: mai file; il testo di esempio è facoltativo e breve. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['encode', 'decode'] },
  variant: { type: 'enum', values: VARIANTS },
  inKind: { type: 'enum', values: ['text', 'hex'] },
  outKind: { type: 'enum', values: ['text', 'hex'] },
  pad: { type: 'boolean' },
  wrap: { type: 'boolean' },
  lineWidth: { type: 'number', min: 0, max: 120, int: true },
  text: { type: 'string', max: 4000 },
};
