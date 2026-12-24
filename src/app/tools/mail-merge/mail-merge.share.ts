// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { EXTENSIONS, MAX_TEMPLATE, SEPARATORS } from './mail-merge';

/** Nel link il modello e le impostazioni: mai il CSV con i dati delle persone. */
export const SHARE_SCHEMA: Schema = {
  template: { type: 'string', max: MAX_TEMPLATE },
  name: { type: 'string', max: 200 },
  ext: { type: 'enum', values: EXTENSIONS },
  separator: { type: 'enum', values: SEPARATORS },
};
