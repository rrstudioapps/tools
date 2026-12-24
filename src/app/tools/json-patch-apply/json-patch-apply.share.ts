// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Formato, operazione e testi dei campi nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  kind: { type: 'enum', values: ['patch', 'merge'] },
  action: { type: 'enum', values: ['apply', 'generate'] },
  doc: { type: 'string', max: 20000 },
  patch: { type: 'string', max: 20000 },
  target: { type: 'string', max: 20000 },
};
