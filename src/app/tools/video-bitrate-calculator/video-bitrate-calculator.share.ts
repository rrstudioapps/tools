// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { MAX_TRACKS, SIZE_UNIT_IDS } from './video-bitrate-calculator';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['size', 'bitrate', 'duration'] },
  h: { type: 'string', max: 10 },
  m: { type: 'string', max: 10 },
  s: { type: 'string', max: 10 },
  video: { type: 'string', max: 16 },
  rate: { type: 'enum', values: ['kbps', 'Mbps'] },
  size: { type: 'string', max: 16 },
  unit: { type: 'enum', values: SIZE_UNIT_IDS },
  audio: { type: 'strings', maxItems: MAX_TRACKS, maxLength: 10 },
  overhead: { type: 'string', max: 10 },
};
