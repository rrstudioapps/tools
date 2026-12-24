// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Solo il modo di guardare l'elenco: mai il file, né il testo del filtro (può contenere pezzi di indirizzi). */
export const SHARE_SCHEMA: Schema = {
  sort: { type: 'enum', values: ['start', 'time', 'size'] },
  type: { type: 'enum', values: ['all', 'document', 'script', 'style', 'image', 'font', 'xhr', 'media', 'other'] },
  errors: { type: 'boolean' },
};
