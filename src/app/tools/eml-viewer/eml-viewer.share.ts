// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const VIEWS = ['html', 'text'] as const;

/** Nel link solo la vista preferita: mai nulla del messaggio. */
export const SHARE_SCHEMA: Schema = {
  view: { type: 'enum', values: VIEWS },
};
