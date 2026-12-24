// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo le impostazioni comuni: mai host, indirizzi, utenti, chiavi o altre righe. */
export const SHARE_SCHEMA: Schema = {
  serverAliveInterval: { type: 'string', max: 5, chars: '0123456789' },
  addKeysToAgent: { type: 'boolean' },
  hashKnownHosts: { type: 'boolean' },
  multiplex: { type: 'boolean' },
};
