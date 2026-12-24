// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { HTTP2_MODES, PRESETS, WWW_MODES } from './nginx-config-generator';

/** Nel link solo impostazioni: mai domini, percorsi, certificati o indirizzi interni. */
export const SHARE_SCHEMA: Schema = {
  preset: { type: 'enum', values: PRESETS },
  websocket: { type: 'boolean' },
  keepPath: { type: 'boolean' },
  https: { type: 'boolean' },
  redirectHttp: { type: 'boolean' },
  www: { type: 'enum', values: WWW_MODES },
  http2: { type: 'enum', values: HTTP2_MODES },
  ipv6: { type: 'boolean' },
  gzip: { type: 'boolean' },
  staticCache: { type: 'boolean' },
  cacheDays: { type: 'string', max: 4, chars: '0123456789' },
  immutable: { type: 'boolean' },
  securityHeaders: { type: 'boolean' },
  hsts: { type: 'boolean' },
  subdomains: { type: 'boolean' },
};
