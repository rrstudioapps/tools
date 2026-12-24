// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { CAPABILITIES, HARDENING, PROTECT_HOME, PROTECT_SYSTEM, RESTARTS, SCHEDULES, SCOPES, SERVICE_TYPES } from './systemd-unit-generator';

/** Nel link solo impostazioni: mai nomi, comandi, percorsi, utenti o variabili di ambiente. */
export const SHARE_SCHEMA: Schema = {
  scope: { type: 'enum', values: SCOPES },
  type: { type: 'enum', values: SERVICE_TYPES },
  restart: { type: 'enum', values: RESTARTS },
  waitNetwork: { type: 'boolean' },
  remainAfterExit: { type: 'boolean' },
  hardening: { type: 'strings', maxItems: HARDENING.length, maxLength: 40, valid: (v) => (HARDENING as readonly string[]).includes(v) },
  protectSystem: { type: 'enum', values: PROTECT_SYSTEM },
  protectHome: { type: 'enum', values: PROTECT_HOME },
  capabilities: { type: 'enum', values: CAPABILITIES },
  timer: { type: 'boolean' },
  schedule: { type: 'enum', values: SCHEDULES },
  persistent: { type: 'boolean' },
};
