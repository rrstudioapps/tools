// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { checkTexts, type CheckResult } from './check';
import type { Options } from './json-schema-validator';
import type { CheckRequest, CheckResponse } from './json-schema-validator.worker';

export const TIMEOUT_MS = 4000;

/** La richiesta è stata annullata o sostituita: il chiamante la ignora. */
export class StaleCheck extends Error {}
export class CheckTimeout extends Error {}

/**
 * Valida in un Web Worker con un tempo massimo. Se scade, riprova senza eseguire i `pattern` (l'esito li segnala
 * come non controllati). Senza worker si lavora nella pagina, sempre senza `pattern`.
 */
export class ValidatorClient {
  private worker: Worker | null = null;
  private stop: ((e: Error) => void) | null = null;
  private nextId = 0;

  constructor(private readonly timeoutMs = TIMEOUT_MS) {}

  async run(schema: string, data: string, options: Options): Promise<CheckResult> {
    this.cancel();
    try {
      return await this.attempt(schema, data, options);
    } catch (e) {
      if (!(e instanceof CheckTimeout) || !options.patterns) throw e;
      return this.attempt(schema, data, { ...options, patterns: false });
    }
  }

  /** Ferma la richiesta in corso, se c'è. */
  cancel(): void {
    this.stop?.(new StaleCheck());
  }

  dispose(): void {
    this.cancel();
    this.kill();
  }

  private kill(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  private attempt(schema: string, data: string, options: Options): Promise<CheckResult> {
    const local = (): CheckResult => checkTexts(schema, data, { ...options, patterns: false });
    let worker: Worker;
    // un worker nuovo per richiesta: nessuno stato "pronto" da ricordare
    this.kill();
    try {
      worker = new Worker(new URL('./json-schema-validator.worker', import.meta.url), { type: 'module' });
    } catch {
      return Promise.resolve().then(local);
    }
    this.worker = worker;
    const id = ++this.nextId;
    return new Promise<CheckResult>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const end = (): void => {
        clearTimeout(timer);
        this.stop = null;
        this.kill();
      };
      this.stop = (e) => {
        end();
        reject(e);
      };
      worker.addEventListener('message', (e: MessageEvent<CheckResponse>) => {
        if (e.data.ready) {
          timer = setTimeout(() => this.stop?.(new CheckTimeout()), this.timeoutMs);
          const msg: CheckRequest = { id, schema, data, options };
          worker.postMessage(msg);
          return;
        }
        if (e.data.id !== id) return;
        end();
        if (e.data.result) resolve(e.data.result);
        else reject(new Error('worker'));
      });
      worker.addEventListener('error', () => {
        end();
        try {
          resolve(local());
        } catch (err) {
          reject(err instanceof Error ? err : new Error('worker'));
        }
      });
    });
  }
}
