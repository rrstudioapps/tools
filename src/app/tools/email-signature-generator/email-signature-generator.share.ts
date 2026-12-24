// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { TEMPLATES } from './email-signature-generator';

/** Dati e aspetto della firma: serve per passare il modello a un collega, che cambia i suoi dati. */
export const SHARE_SCHEMA: Schema = {
  name: { type: 'string', max: 100 },
  role: { type: 'string', max: 100 },
  company: { type: 'string', max: 100 },
  phone: { type: 'string', max: 40 },
  mobile: { type: 'string', max: 40 },
  email: { type: 'string', max: 200 },
  website: { type: 'string', max: 300 },
  address: { type: 'string', max: 200 },
  linkedin: { type: 'string', max: 300 },
  image: { type: 'string', max: 500 },
  note: { type: 'string', max: 600 },
  template: { type: 'enum', values: TEMPLATES },
  accent: { type: 'string', max: 7, chars: '#0123456789abcdefABCDEF' },
  text: { type: 'string', max: 7, chars: '#0123456789abcdefABCDEF' },
  font: { type: 'enum', values: ['arial', 'verdana', 'georgia', 'trebuchet'] },
};
