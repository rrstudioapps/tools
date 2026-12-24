// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const TEXT_FIELDS = ['height', 'target', 'risers', 'tread', 'maxRun'] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export const SHARE_SCHEMA: Schema = Object.fromEntries(TEXT_FIELDS.map((f) => [f, { type: 'string', max: 10 } as const]));
