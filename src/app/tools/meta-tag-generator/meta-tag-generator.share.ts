// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { CARD_TYPES, PAGE_TYPES } from './meta-tag-generator';

/** Tutti i campi del modulo (sono dati destinati a finire in una pagina pubblica). */
export const SHARE_SCHEMA: Schema = {
  title: { type: 'string', max: 300 },
  description: { type: 'string', max: 1000 },
  url: { type: 'string', max: 2000 },
  siteName: { type: 'string', max: 200 },
  image: { type: 'string', max: 2000 },
  imageAlt: { type: 'string', max: 500 },
  type: { type: 'enum', values: PAGE_TYPES },
  locale: { type: 'string', max: 10 },
  card: { type: 'enum', values: CARD_TYPES },
  twitterSite: { type: 'string', max: 30 },
  index: { type: 'boolean' },
  follow: { type: 'boolean' },
  noarchive: { type: 'boolean' },
  nosnippet: { type: 'boolean' },
  largePreview: { type: 'boolean' },
  themeLight: { type: 'string', max: 60 },
  themeDark: { type: 'string', max: 60 },
  basics: { type: 'boolean' },
};
