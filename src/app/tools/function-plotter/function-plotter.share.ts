// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_EXPR, MAX_FUNCTIONS } from './function-plotter';

/** Nel link: funzioni, unità degli angoli, riquadro e intervallo della tabella. */
export const SHARE_SCHEMA: Schema = {
  exprs: { type: 'strings', maxItems: MAX_FUNCTIONS, maxLength: MAX_EXPR },
  angle: { type: 'enum', values: ['deg', 'rad'] },
  xmin: { type: 'string', max: 30 },
  xmax: { type: 'string', max: 30 },
  ymin: { type: 'string', max: 30 },
  ymax: { type: 'string', max: 30 },
  from: { type: 'string', max: 30 },
  to: { type: 'string', max: 30 },
  step: { type: 'string', max: 30 },
};
