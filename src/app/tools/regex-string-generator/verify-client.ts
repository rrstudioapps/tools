// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { VerifyRequest } from './regex-string-generator';
import type { WorkerMessage } from './verify.worker';

/** Tempo massimo per la verifica prima di fermare il Worker. */
export const VERIFY_TIMEOUT_MS = 2000;

export interface VerifyResult {
  /** true/false secondo la RegExp; undefined se non si è fatto in tempo a provarla. */
  match: (boolean | undefined)[];
  miss: (boolean | undefined)[];
  timedOut: boolean;
}

export class NoWorker extends Error {}

/**
 * Un Worker per ogni verifica: allo scadere del tempo si termina e si tengono i risultati già arrivati.
 * Restituisce la promessa e la funzione che annulla (in quel caso la promessa non si risolve).
 */
export function runVerify(req: VerifyRequest, timeoutMs = VERIFY_TIMEOUT_MS): { result: Promise<VerifyResult>; cancel: () => void } {
  let cancel = (): void => undefined;
  const result = new Promise<VerifyResult>((resolve, reject) => {
    if (typeof Worker === 'undefined') return reject(new NoWorker());
    let worker: Worker;
    try {
      worker = new Worker(new URL('./verify.worker', import.meta.url), { type: 'module' });
    } catch {
      return reject(new NoWorker());
    }
    const out: VerifyResult = { match: new Array(req.match.length), miss: new Array(req.miss.length), timedOut: false };
    let timer: ReturnType<typeof setTimeout> | undefined;
    cancel = (): void => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.addEventListener('message', (e: MessageEvent<WorkerMessage>) => {
      const msg = e.data;
      if (msg.type === 'ready') {
        timer = setTimeout(() => {
          cancel();
          resolve({ ...out, timedOut: true });
        }, timeoutMs);
        worker.postMessage(req);
      } else if (msg.type === 'verdict') out[msg.verdict.list][msg.verdict.index] = msg.verdict.ok;
      else {
        cancel();
        resolve(out);
      }
    });
    worker.addEventListener('error', () => {
      cancel();
      reject(new NoWorker());
    });
  });
  return { result, cancel: () => cancel() };
}
