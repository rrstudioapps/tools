// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_COEFF_LENGTH } from './equation-solver';

/** Stato dello strumento che finisce nel link di condivisione: tipo di equazione e coefficienti. */
export const SHARE_SCHEMA: Schema = {
  kind: { type: 'enum', values: ['linear', 'quadratic', 'cubic', 'sys2', 'sys3'] },
  coeffs: { type: 'strings', maxItems: 12, maxLength: MAX_COEFF_LENGTH },
};
