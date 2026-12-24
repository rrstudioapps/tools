// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

const text = { type: 'string', max: 30 } as const;

/** Nel link: tipo di calcolo, distribuzione, code e valori digitati. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['value', 'percentile', 'between', 'critical', 'ci'] },
  dist: { type: 'enum', values: ['normal', 't'] },
  tail: { type: 'enum', values: ['two', 'left', 'right'] },
  mean: text,
  sd: text,
  df: text,
  x: text,
  t: text,
  p: text,
  a: text,
  b: text,
  ta: text,
  tb: text,
  alpha: text,
  n: text,
  level: text,
};
