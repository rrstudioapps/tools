// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const DELIMITERS = [',', ';', '\t', '|'] as const;

/** Nel link solo impostazioni: mai il contenuto del CSV, i filtri o il testo cercato. */
export const SHARE_SCHEMA: Schema = {
  header: { type: 'boolean' },
  delimiter: { type: 'enum', values: DELIMITERS },
  bom: { type: 'boolean' },
  neutralize: { type: 'boolean' },
};
