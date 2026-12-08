// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { Schema } from '../../shared/share-state';
import { isValidZone } from '../timezone-converter/timezones';
import { MAX_ZONES } from './stopwatch-world-clock';

/** Scheda aperta ed elenco dei fusi dell'orologio mondiale (mai il tempo del cronometro né i giri). */
export const SHARE_SCHEMA: Schema = {
  tab: { type: 'enum', values: ['watch', 'world'] },
  zones: { type: 'strings', maxItems: MAX_ZONES, maxLength: 80, valid: isValidZone },
};
