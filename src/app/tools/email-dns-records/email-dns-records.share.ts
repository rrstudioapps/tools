// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_KEY, POLICIES } from './email-dns-records';

/** Dati destinati al DNS pubblico. La chiave finisce nel link solo se è riconosciuta come pubblica. */
export const SHARE_SCHEMA: Schema = {
  kind: { type: 'enum', values: ['spf', 'dkim', 'dmarc'] },
  action: { type: 'enum', values: ['make', 'check'] },
  domain: { type: 'string', max: 253 },
  mx: { type: 'boolean' },
  a: { type: 'boolean' },
  ip4: { type: 'string', max: 2000 },
  ip6: { type: 'string', max: 2000 },
  include: { type: 'string', max: 2000 },
  all: { type: 'enum', values: ['-all', '~all', '?all'] },
  selector: { type: 'string', max: 100 },
  key: { type: 'string', max: MAX_KEY },
  testing: { type: 'boolean' },
  strict: { type: 'boolean' },
  p: { type: 'enum', values: POLICIES },
  sp: { type: 'enum', values: ['', ...POLICIES] },
  rua: { type: 'string', max: 1000 },
  ruf: { type: 'string', max: 1000 },
  adkim: { type: 'enum', values: ['r', 's'] },
  aspf: { type: 'enum', values: ['r', 's'] },
  text: { type: 'string', max: 5000 },
};
