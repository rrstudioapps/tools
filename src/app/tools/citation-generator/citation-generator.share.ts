// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { SOURCE_TYPES } from './source';
import { STYLE_IDS } from './styles';

/** Lunghezza massima della bibliografia (in BibTeX) che entra nel link. */
export const MAX_SHARED_BIB = 6000;

/** Stile, tipo di fonte e bibliografia: dati pubblici di pubblicazioni, niente di segreto. */
export const SHARE_SCHEMA: Schema = {
  style: { type: 'enum', values: STYLE_IDS },
  type: { type: 'enum', values: SOURCE_TYPES },
  bib: { type: 'string', max: MAX_SHARED_BIB },
};
