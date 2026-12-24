// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { IN_POLICIES, MAX_RULES, OUT_POLICIES, decodeRule } from './firewall-rules-generator';

export const SHARE_SCHEMA: Schema = {
  inPolicy: { type: 'enum', values: IN_POLICIES },
  outPolicy: { type: 'enum', values: OUT_POLICIES },
  blockForward: { type: 'boolean' },
  ssh: { type: 'boolean' },
  sshPort: { type: 'string', max: 5 },
  sshSource: { type: 'string', max: 50 },
  sshLimit: { type: 'boolean' },
  ping: { type: 'boolean' },
  ufwReset: { type: 'boolean' },
  rules: { type: 'strings', maxItems: MAX_RULES, maxLength: 300, valid: (v) => decodeRule(v) !== null },
  target: { type: 'enum', values: ['ufw', 'v4', 'v6', 'nft'] },
};
