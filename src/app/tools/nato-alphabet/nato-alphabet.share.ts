// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { ALPHABET_IDS } from './nato-alphabet';

/** Impostazioni e testo da compitare che finiscono nel link di condivisione. */
export const SHARE_SCHEMA: Schema = {
  alphabet: { type: 'enum', values: ALPHABET_IDS },
  direction: { type: 'enum', values: ['spell', 'decode'] },
  // in decodifica le parole sono molto più lunghe del testo che rappresentano
  text: { type: 'string', max: 16000 },
};
