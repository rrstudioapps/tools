// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';

export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: ['count', 'groups', 'binomial', 'atleast', 'birthday'] },
  n: { type: 'string', max: 10 },
  k: { type: 'string', max: 10 },
  word: { type: 'string', max: 2000 },
  trials: { type: 'string', max: 10 },
  prob: { type: 'string', max: 30 },
  successes: { type: 'string', max: 10 },
  attempts: { type: 'string', max: 15 },
  target: { type: 'string', max: 30 },
  people: { type: 'string', max: 10 },
  days: { type: 'string', max: 15 },
};
