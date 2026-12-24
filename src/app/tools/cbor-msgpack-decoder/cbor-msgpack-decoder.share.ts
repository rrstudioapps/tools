// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo le impostazioni, mai i dati incollati (possono contenere token o chiavi). */
export const SHARE_SCHEMA: Schema = {
  dir: { type: 'enum', values: ['decode', 'encode'] },
  format: { type: 'enum', values: ['cbor', 'msgpack'] },
  enc: { type: 'enum', values: ['auto', 'hex', 'base64'] },
};
