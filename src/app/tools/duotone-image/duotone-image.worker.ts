// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { flattenWhite } from '../image-filters/image-filters';
import { type DuotoneSettings, applyDuotone } from './duotone-image';

export interface DuotoneRequest {
  id: number;
  buffer: ArrayBuffer;
  width: number;
  height: number;
  settings: DuotoneSettings;
  /** Il JPG non ha trasparenza: lo sfondo diventa bianco. */
  flatten: boolean;
}
export type DuotoneResponse = { id: number; ok: true; buffer: ArrayBuffer } | { id: number; ok: false };

const scope = self as unknown as {
  addEventListener(type: 'message', fn: (e: MessageEvent<DuotoneRequest>) => void): void;
  postMessage(msg: DuotoneResponse, transfer?: Transferable[]): void;
};

scope.addEventListener('message', (e) => {
  const { id, buffer, settings, flatten } = e.data;
  try {
    const px = new Uint8ClampedArray(buffer);
    applyDuotone(px, settings);
    if (flatten) flattenWhite(px);
    scope.postMessage({ id, ok: true, buffer }, [buffer]);
  } catch {
    scope.postMessage({ id, ok: false });
  }
});
