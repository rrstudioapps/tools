// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo data, ora ed emisfero. */
export const SHARE_SCHEMA: Schema = {
  date: { type: 'string', max: 10, chars: '0123456789-' },
  time: { type: 'string', max: 5, chars: '0123456789:' },
  south: { type: 'boolean' },
};
