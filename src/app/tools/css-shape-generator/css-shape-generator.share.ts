// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { BLOB_POINTS, MAX_SEED, WAVE_AMPLITUDE, WAVE_COUNT, WAVE_LAYERS, isHexColor } from './css-shape-generator';

const int = (min: number, max: number) => ({ type: 'number', min, max, int: true }) as const;
const percent = { type: 'number', min: 0, max: 100 } as const;

export const SHARE_SCHEMA: Schema = {
  tab: { type: 'enum', values: ['radius', 'blob', 'wave', 'clip'] },
  unit: { type: 'enum', values: ['%', 'px'] },
  radii: { type: 'string', max: 80, chars: '0123456789.,' },
  color: { type: 'string', max: 7, valid: isHexColor },
  blobPoints: int(...BLOB_POINTS),
  irregularity: int(0, 100),
  blobSeed: int(0, MAX_SEED),
  waveCount: int(...WAVE_COUNT),
  amplitude: int(...WAVE_AMPLITUDE),
  waveSeed: int(0, MAX_SEED),
  layers: int(...WAVE_LAYERS),
  flip: { type: 'boolean' },
  shape: { type: 'enum', values: ['polygon', 'circle', 'ellipse', 'inset'] },
  points: { type: 'string', max: 300, chars: '0123456789., %' },
  r: percent,
  rx: percent,
  ry: percent,
  cx: percent,
  cy: percent,
  top: percent,
  right: percent,
  bottom: percent,
  left: percent,
  round: percent,
};
