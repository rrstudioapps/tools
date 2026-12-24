// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Origine e testo della zona (i record DNS pubblicati sono pubblici); solo quando si preme il pulsante. */
export const SHARE_SCHEMA: Schema = {
  origin: { type: 'string', max: 255 },
  text: { type: 'string', max: 20_000 },
};
