// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_NAME } from './file-type-checker';

/** Solo il nome scritto a mano: mai i file né i loro nomi. */
export const SHARE_SCHEMA: Schema = {
  name: { type: 'string', max: MAX_NAME },
};
