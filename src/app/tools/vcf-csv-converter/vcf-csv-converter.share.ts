// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const STYLES = ['google', 'outlook'] as const;
export const VERSIONS = ['3.0', '4.0'] as const;
export const DELIMITERS = [',', ';'] as const;

/** Nel link solo impostazioni: mai nomi, recapiti o il contenuto della rubrica. */
export const SHARE_SCHEMA: Schema = {
  style: { type: 'enum', values: STYLES },
  version: { type: 'enum', values: VERSIONS },
  delimiter: { type: 'enum', values: DELIMITERS },
  merge: { type: 'boolean' },
  neutralize: { type: 'boolean' },
};
