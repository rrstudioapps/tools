// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { LIMITS } from './maze-generator';

const int = ([min, max]: readonly [number, number]) => ({ type: 'number' as const, min, max, int: true });

export const SHARE_SCHEMA: Schema = {
  shape: { type: 'enum', values: ['rect', 'circle'] },
  difficulty: { type: 'enum', values: ['easy', 'medium', 'hard'] },
  cols: int(LIMITS.cols),
  rows: int(LIMITS.rows),
  rings: int(LIMITS.rings),
  seed: int(LIMITS.seed),
  sheets: int(LIMITS.sheets),
  solution: { type: 'boolean' },
};
