// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le opzioni: il file di configurazione contiene password e chiavi e non entra mai nel link. */
export const SHARE_SCHEMA: Schema = {
  nest: { type: 'enum', values: ['colon', 'dot', 'none'] },
  wrap: { type: 'enum', values: ['root', 'section'] },
  infer: { type: 'boolean' },
  custom: { type: 'boolean' },
  maskSecrets: { type: 'boolean' },
  indent: { type: 'enum', values: ['0', '2', '4'] },
};
