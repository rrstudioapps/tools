// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_PATH, MAX_TEXT, STYLES } from './svg-badge-generator';

/** Il badge intero: testi, colori, stile, icona e indirizzi (niente di segreto). */
export const SHARE_SCHEMA: Schema = {
  label: { type: 'string', max: MAX_TEXT },
  value: { type: 'string', max: MAX_TEXT },
  labelBg: { type: 'string', max: 7 },
  valueBg: { type: 'string', max: 7 },
  style: { type: 'enum', values: STYLES },
  icon: { type: 'string', max: MAX_PATH },
  iconBox: { type: 'string', max: 10 },
  src: { type: 'string', max: 500 },
  link: { type: 'string', max: 500 },
};
