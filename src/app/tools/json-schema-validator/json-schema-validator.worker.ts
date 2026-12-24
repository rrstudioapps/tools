// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { checkTexts, type CheckResult } from './check';
import type { Options } from './json-schema-validator';

export interface CheckRequest {
  id: number;
  schema: string;
  data: string;
  options: Options;
}
export type CheckResponse = { ready: true } | { ready?: false; id: number; result: CheckResult | null };

const scope = self as unknown as {
  addEventListener(type: 'message', fn: (e: MessageEvent<CheckRequest>) => void): void;
  postMessage(msg: CheckResponse): void;
};

scope.addEventListener('message', (e) => {
  const { id, schema, data, options } = e.data;
  let result: CheckResult | null;
  try {
    result = checkTexts(schema, data, options);
  } catch {
    result = null;
  }
  scope.postMessage({ id, result });
});
// un pattern dello schema potrebbe non finire mai: "ready" avvia il conto del tempo massimo
scope.postMessage({ ready: true });
