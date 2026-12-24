// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { OPERATIONS } from './text-wrapper';

/** Solo le impostazioni finiscono nel link: il testo da lavorare no. */
export const SHARE_SCHEMA: Schema = {
  op: { type: 'enum', values: OPERATIONS },
  width: { type: 'string', max: 6 },
  indent: { type: 'string', max: 6 },
  hanging: { type: 'string', max: 6 },
  wide: { type: 'boolean' },
  breakWords: { type: 'boolean' },
  reflow: { type: 'boolean' },
  separator: { type: 'string', max: 100 },
  trim: { type: 'boolean' },
  skipEmpty: { type: 'boolean' },
  keepParagraphs: { type: 'boolean' },
  prefix: { type: 'string', max: 200 },
  suffix: { type: 'string', max: 200 },
  add: { type: 'string', max: 6 },
  remove: { type: 'string', max: 6 },
  tab: { type: 'boolean' },
  skipBlank: { type: 'boolean' },
};
