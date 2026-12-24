// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const SHARE_SCHEMA: Schema = {
  text: { type: 'string', max: 4000 },
  order: { type: 'enum', values: ['spec', 'input'] },
};
