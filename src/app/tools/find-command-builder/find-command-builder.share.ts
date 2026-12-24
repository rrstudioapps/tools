// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { ACTIONS, AGES, COMPARES, EXEC_MODES, NAME_MODES, PERM_MODES, SIZE_UNITS, SYSTEMS, TIME_FIELDS, TIME_UNITS, TYPES } from './find-command-builder';

/** Nel link solo impostazioni e numeri: mai percorsi, nomi, utenti, esclusioni o comandi. */
export const SHARE_SCHEMA: Schema = {
  system: { type: 'enum', values: SYSTEMS },
  nameMode: { type: 'enum', values: NAME_MODES },
  ignoreCase: { type: 'boolean' },
  type: { type: 'enum', values: TYPES },
  sizeCmp: { type: 'enum', values: COMPARES },
  size: { type: 'string', max: 7, chars: '0123456789' },
  sizeUnit: { type: 'enum', values: SIZE_UNITS },
  exactBytes: { type: 'boolean' },
  timeField: { type: 'enum', values: TIME_FIELDS },
  age: { type: 'enum', values: AGES },
  time: { type: 'string', max: 8, chars: '0123456789' },
  timeUnit: { type: 'enum', values: TIME_UNITS },
  perm: { type: 'string', max: 4, chars: '01234567' },
  permMode: { type: 'enum', values: PERM_MODES },
  empty: { type: 'boolean' },
  minDepth: { type: 'string', max: 3, chars: '0123456789' },
  maxDepth: { type: 'string', max: 3, chars: '0123456789' },
  action: { type: 'enum', values: ACTIONS },
  execMode: { type: 'enum', values: EXEC_MODES },
};
