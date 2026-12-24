// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { FilterSettings } from './image-filters';
import type { FilterRequest, FilterResponse } from './image-filters.worker';

/** Il worker non c'è o non ce l'ha fatta: chi chiama rilegge l'immagine e calcola nella pagina. */
export class FilterWorkerError extends Error {}

/** Applica i filtri in un Web Worker: con foto da decine di megapixel la pagina resta usabile. I pixel si trasferiscono, senza copie. */
export class FilterClient {
  private worker: Worker | null = null;
  private failed = false;
  private nextId = 0;
  private readonly pending = new Map<number, { resolve: (px: Uint8ClampedArray<ArrayBuffer>) => void; reject: (e: Error) => void }>();

  /** Attenzione: dopo la chiamata `px` è vuoto, il suo buffer passa al worker. */
  run(px: Uint8ClampedArray<ArrayBuffer>, width: number, height: number, settings: FilterSettings, flatten: boolean): Promise<Uint8ClampedArray<ArrayBuffer>> {
    const worker = this.ensure();
    if (!worker) return Promise.reject(new FilterWorkerError());
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      this.pending.set(id, { resolve, reject });
      const msg: FilterRequest = { id, buffer: px.buffer, width, height, settings, flatten };
      worker.postMessage(msg, [px.buffer]);
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new FilterWorkerError());
    this.pending.clear();
  }

  private ensure(): Worker | null {
    if (this.failed || typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;
    try {
      const w = new Worker(new URL('./image-filters.worker', import.meta.url), { type: 'module' });
      w.addEventListener('message', (e: MessageEvent<FilterResponse>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.ok) p.resolve(new Uint8ClampedArray(e.data.buffer));
        else p.reject(new FilterWorkerError());
      });
      w.addEventListener('error', () => {
        this.failed = true;
        this.dispose();
      });
      this.worker = w;
      return w;
    } catch {
      this.failed = true;
      return null;
    }
  }
}
