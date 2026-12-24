// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { INPUT_MODES, MARKERS, MAX_TREE_DEPTH, SORTS, STYLES } from './directory-tree-generator';

/** Nel link solo le impostazioni: i nomi di file e cartelle non vengono mai inclusi. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: INPUT_MODES },
  style: { type: 'enum', values: STYLES },
  sort: { type: 'enum', values: SORTS },
  marker: { type: 'enum', values: MARKERS },
  slash: { type: 'boolean' },
  dirsOnly: { type: 'boolean' },
  summary: { type: 'boolean' },
  depth: { type: 'number', min: 0, max: MAX_TREE_DEPTH, int: true },
  ignore: { type: 'string', max: 500 },
};
