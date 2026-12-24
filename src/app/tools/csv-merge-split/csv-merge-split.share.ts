// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const MODES = ['merge', 'split', 'join'] as const;
export const SPLIT_BY = ['count', 'value'] as const;
export const JOIN_TYPES = ['inner', 'left'] as const;
export const DELIMITERS = [',', ';', '\t', '|'] as const;

/** Nel link solo impostazioni: mai file, nomi di colonna o dati. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: MODES },
  header: { type: 'boolean' },
  source: { type: 'boolean' },
  splitBy: { type: 'enum', values: SPLIT_BY },
  perFile: { type: 'number', min: 1, max: 300000, int: true },
  join: { type: 'enum', values: JOIN_TYPES },
  loose: { type: 'boolean' },
  delimiter: { type: 'enum', values: DELIMITERS },
  bom: { type: 'boolean' },
  neutralize: { type: 'boolean' },
};
