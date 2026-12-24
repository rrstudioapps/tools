// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { SEPARATORS } from './json-flatten';

/** Opzioni e testo di ingresso nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  direction: { type: 'enum', values: ['flatten', 'unflatten'] },
  separator: { type: 'enum', values: SEPARATORS },
  arrays: { type: 'enum', values: ['bracket', 'dot'] },
  text: { type: 'string', max: 20000 },
};
