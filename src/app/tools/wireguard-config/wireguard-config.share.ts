// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo impostazioni: mai chiavi, nomi dei client o indirizzo del server. */
export const SHARE_SCHEMA: Schema = {
  network4: { type: 'string', max: 20 },
  network6: { type: 'string', max: 50 },
  port: { type: 'string', max: 5 },
  dns: { type: 'string', max: 400 },
  allowedMode: { type: 'enum', values: ['full', 'vpn', 'custom'] },
  allowedCustom: { type: 'string', max: 2000 },
  keepalive: { type: 'string', max: 5 },
  usePsk: { type: 'boolean' },
  nat: { type: 'boolean' },
  iface: { type: 'string', max: 15 },
};
