// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_COPIES, MAX_FONT, MAX_GRID, MAX_OFFSET, MIN_FONT, TEMPLATE_IDS } from './label-sheet';

/** Nel link solo impostazioni: mai l'elenco, il CSV, il modello del testo o i nomi delle colonne. */
export const SHARE_SCHEMA: Schema = {
  template: { type: 'enum', values: TEMPLATE_IDS },
  page: { type: 'enum', values: ['a4', 'letter'] },
  cols: { type: 'string', max: 3, chars: '0123456789' },
  rows: { type: 'string', max: 3, chars: '0123456789' },
  w: { type: 'string', max: 8, chars: '0123456789.,' },
  h: { type: 'string', max: 8, chars: '0123456789.,' },
  left: { type: 'string', max: 8, chars: '0123456789.,' },
  top: { type: 'string', max: 8, chars: '0123456789.,' },
  gapX: { type: 'string', max: 8, chars: '0123456789.,' },
  gapY: { type: 'string', max: 8, chars: '0123456789.,' },
  mode: { type: 'enum', values: ['lines', 'blocks', 'csv'] },
  code: { type: 'enum', values: ['none', 'qr', 'code128', 'ean13'] },
  align: { type: 'enum', values: ['left', 'center'] },
  bold: { type: 'boolean' },
  outline: { type: 'boolean' },
  size: { type: 'number', min: MIN_FONT, max: MAX_FONT },
  padding: { type: 'number', min: 0, max: 10 },
  copies: { type: 'number', min: 1, max: MAX_COPIES, int: true },
  skip: { type: 'number', min: 0, max: MAX_GRID * MAX_GRID - 1, int: true },
  offsetX: { type: 'number', min: -MAX_OFFSET, max: MAX_OFFSET },
  offsetY: { type: 'number', min: -MAX_OFFSET, max: MAX_OFFSET },
};
