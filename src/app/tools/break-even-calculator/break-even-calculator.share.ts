// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const SHARE_SCHEMA: Schema = {
  fixedText: { type: 'string', max: 30 },
  priceText: { type: 'string', max: 30 },
  variableText: { type: 'string', max: 30 },
  targetText: { type: 'string', max: 30 },
  expectedText: { type: 'string', max: 30 },
};
