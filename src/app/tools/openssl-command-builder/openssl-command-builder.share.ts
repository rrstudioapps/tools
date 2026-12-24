// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import {
  CONVERSIONS, CURVES, DIGESTS, DIRECTIONS, FINGERPRINTS, FORMATS, KEY_TYPES, MATCH_KINDS, PFX_PARTS, READ_KINDS, RSA_BITS, STARTTLS, TASKS,
} from './openssl-command-builder';

const digits = { type: 'string', max: 8, chars: '0123456789' } as const;

/** Nel link solo compito e opzioni: mai nomi di file, dati del certificato o nomi di server. */
export const SHARE_SCHEMA: Schema = {
  task: { type: 'enum', values: TASKS },
  keyType: { type: 'enum', values: KEY_TYPES },
  rsaBits: { type: 'enum', values: RSA_BITS },
  curve: { type: 'enum', values: CURVES },
  keyEncrypt: { type: 'boolean' },
  newKey: { type: 'boolean' },
  days: digits,
  digest: { type: 'enum', values: DIGESTS },
  serverAuth: { type: 'boolean' },
  readKind: { type: 'enum', values: READ_KINDS },
  format: { type: 'enum', values: FORMATS },
  starttls: { type: 'enum', values: STARTTLS },
  showcerts: { type: 'boolean' },
  conversion: { type: 'enum', values: CONVERSIONS },
  pfxPart: { type: 'enum', values: PFX_PARTS },
  noKeyPassword: { type: 'boolean' },
  oldCompat: { type: 'boolean' },
  matchKind: { type: 'enum', values: MATCH_KINDS },
  fingerprint: { type: 'enum', values: FINGERPRINTS },
  direction: { type: 'enum', values: DIRECTIONS },
  iter: digits,
};
