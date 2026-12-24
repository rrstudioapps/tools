// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { COPY_MODES, DIRECTIONS, FLAGS } from './rsync-command-builder';

/** Nel link solo le opzioni: mai percorsi, server, utenti, chiavi o esclusioni. */
export const SHARE_SCHEMA: Schema = {
  direction: { type: 'enum', values: DIRECTIONS },
  copy: { type: 'enum', values: COPY_MODES },
  ...Object.fromEntries(FLAGS.map((flag) => [flag, { type: 'boolean' as const }])),
};
