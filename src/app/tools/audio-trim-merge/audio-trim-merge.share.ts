// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

/** Nel link solo le impostazioni di uscita: mai file audio né tempi dei singoli file. */
export const SHARE_SCHEMA: Schema = {
  channels: { type: 'enum', values: ['stereo', 'mono'] },
  fadeIn: { type: 'string', max: 8, chars: '0123456789.,:' },
  fadeOut: { type: 'string', max: 8, chars: '0123456789.,:' },
  normalize: { type: 'boolean' },
};
