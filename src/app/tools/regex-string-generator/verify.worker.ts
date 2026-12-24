// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { verify, type Verdict, type VerifyRequest } from './regex-string-generator';

export type WorkerMessage = { type: 'ready' } | { type: 'done' } | { type: 'verdict'; verdict: Verdict };

const scope = self as unknown as {
  addEventListener(type: 'message', fn: (e: MessageEvent<VerifyRequest>) => void): void;
  postMessage(msg: WorkerMessage): void;
};

scope.addEventListener('message', (e) => {
  verify(e.data, (verdict) => scope.postMessage({ type: 'verdict', verdict }));
  scope.postMessage({ type: 'done' });
});
// il conto del tempo parte da qui, non da quando il browser inizia a scaricare il worker
scope.postMessage({ type: 'ready' });
