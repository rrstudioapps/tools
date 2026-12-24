// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { BULLETS, EMPHASIS, FENCES, HEADING_STYLES, IMAGE_MODES, LINK_STYLES } from './html-to-markdown';

/** Nel link solo le opzioni di stile: mai l'HTML incollato. */
export const SHARE_SCHEMA: Schema = {
  headings: { type: 'enum', values: HEADING_STYLES },
  bullet: { type: 'enum', values: BULLETS },
  emphasis: { type: 'enum', values: EMPHASIS },
  fence: { type: 'enum', values: FENCES },
  links: { type: 'enum', values: LINK_STYLES },
  images: { type: 'enum', values: IMAGE_MODES },
};
