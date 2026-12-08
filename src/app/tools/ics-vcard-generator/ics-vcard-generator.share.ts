// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { FREQS, REMINDERS, ZONES } from './ics-vcard-generator';

/** Nel link solo impostazioni: mai titoli, luoghi, nomi, telefoni, email o note. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['event', 'contact'] },
  version: { type: 'enum', values: ['3.0', '4.0'] },
  allDay: { type: 'boolean' },
  zone: { type: 'enum', values: ZONES },
  reminder: { type: 'enum', values: REMINDERS },
  freq: { type: 'enum', values: FREQS },
};
