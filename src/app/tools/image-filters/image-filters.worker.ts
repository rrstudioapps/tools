// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { FilterSettings, applyFilters, flattenWhite } from './image-filters';

export interface FilterRequest {
  id: number;
  buffer: ArrayBuffer;
  width: number;
  height: number;
  settings: FilterSettings;
  /** Il JPG non ha trasparenza: lo sfondo diventa bianco. */
  flatten: boolean;
}
export type FilterResponse = { id: number; ok: true; buffer: ArrayBuffer } | { id: number; ok: false };

const scope = self as unknown as {
  addEventListener(type: 'message', fn: (e: MessageEvent<FilterRequest>) => void): void;
  postMessage(msg: FilterResponse, transfer?: Transferable[]): void;
};

scope.addEventListener('message', (e) => {
  const { id, buffer, width, height, settings, flatten } = e.data;
  try {
    const px = new Uint8ClampedArray(buffer);
    applyFilters(px, width, height, settings);
    if (flatten) flattenWhite(px);
    scope.postMessage({ id, ok: true, buffer }, [buffer]);
  } catch {
    scope.postMessage({ id, ok: false });
  }
});
