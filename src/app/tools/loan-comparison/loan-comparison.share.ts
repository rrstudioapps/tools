// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { FieldSpec, Schema } from '../../shared/share-state';

const text: FieldSpec = { type: 'string', max: 30 };

export const SHARE_SCHEMA: Schema = {
  three: { type: 'boolean' },
  ...Object.fromEntries(['a', 'b', 'c'].flatMap((l) => ['Amount', 'Tan', 'Months', 'Upfront', 'Monthly'].map((f) => [l + f, text]))),
};
