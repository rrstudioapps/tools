// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le opzioni di salvataggio: mai file, tag o copertine. */
export const SHARE_SCHEMA: Schema = {
  version: { type: 'enum', values: ['3', '4'] },
  v1: { type: 'enum', values: ['keep', 'add', 'remove'] },
  template: { type: 'string', max: 200 },
};
