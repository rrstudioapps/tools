// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { COMPRESSIONS, MODES, SYSTEMS } from './tar-command-builder';

/** Nel link solo le opzioni: mai nomi di archivi, file, cartelle o esclusioni. */
export const SHARE_SCHEMA: Schema = {
  system: { type: 'enum', values: SYSTEMS },
  mode: { type: 'enum', values: MODES },
  compression: { type: 'enum', values: COMPRESSIONS },
  mkdir: { type: 'boolean' },
  strip: { type: 'string', max: 3, chars: '0123456789' },
  verbose: { type: 'boolean' },
  keep: { type: 'boolean' },
};
