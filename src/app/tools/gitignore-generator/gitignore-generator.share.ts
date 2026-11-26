// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { isTemplateId } from './gitignore-generator';

/** Impostazioni nel link di condivisione: modelli scelti, voci personali e opzioni di .editorconfig. */
export const SHARE_SCHEMA: Schema = {
  ids: { type: 'strings', maxItems: 60, maxLength: 30, valid: isTemplateId },
  extra: { type: 'string', max: 2000 },
  withEc: { type: 'boolean' },
  root: { type: 'boolean' },
  indentStyle: { type: 'enum', values: ['space', 'tab'] },
  indentSize: { type: 'number', min: 1, max: 16, int: true },
  endOfLine: { type: 'enum', values: ['lf', 'crlf', 'cr'] },
  charset: { type: 'enum', values: ['utf-8', 'utf-8-bom', 'latin1', 'utf-16be', 'utf-16le'] },
  trimTrailing: { type: 'boolean' },
  finalNewline: { type: 'boolean' },
  markdownKeepSpaces: { type: 'boolean' },
  makefileTabs: { type: 'boolean' },
};
