// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo le impostazioni di visualizzazione: mai gli user-agent incollati (possono venire da log privati). */
export const SHARE_SCHEMA: Schema = {
  dim: { type: 'enum', values: ['browser', 'os', 'device', 'bot'] },
  versions: { type: 'boolean' },
};
