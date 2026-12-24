// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import {
  AUDIO_FORMATS, CODECS, CONCAT_MODES, END_MODES, FORMATS, FRAME_MODES, IMAGE_FORMATS, PRESETS, RECIPES, SCALE_FITS, SEEKS, SUB_MODES,
} from './ffmpeg-command-builder';

const digits = { type: 'string', max: 12, chars: '0123456789.,:' } as const;

/** Nel link solo ricetta e impostazioni: mai nomi di file o percorsi. */
export const SHARE_SCHEMA: Schema = {
  recipe: { type: 'enum', values: RECIPES },
  overwrite: { type: 'boolean' },
  format: { type: 'enum', values: FORMATS },
  remux: { type: 'boolean' },
  codec: { type: 'enum', values: CODECS },
  crf: digits,
  preset: { type: 'enum', values: PRESETS },
  copyAudio: { type: 'boolean' },
  start: digits,
  end: digits,
  endMode: { type: 'enum', values: END_MODES },
  seek: { type: 'enum', values: SEEKS },
  copy: { type: 'boolean' },
  width: digits,
  height: digits,
  fit: { type: 'enum', values: SCALE_FITS },
  audioFormat: { type: 'enum', values: AUDIO_FORMATS },
  fps: digits,
  gifWidth: digits,
  concatMode: { type: 'enum', values: CONCAT_MODES },
  hasAudio: { type: 'boolean' },
  subMode: { type: 'enum', values: SUB_MODES },
  language: { type: 'string', max: 3, chars: 'abcdefghijklmnopqrstuvwxyz' },
  factor: digits,
  frameMode: { type: 'enum', values: FRAME_MODES },
  interval: digits,
  imageFormat: { type: 'enum', values: IMAGE_FORMATS },
};
