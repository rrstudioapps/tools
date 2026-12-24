// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, PLATFORM_ID, WritableSignal, effect, inject } from '@angular/core';

/**
 * Anteprima di un SVG servito come immagine da un object URL: ad ogni cambio dell'SVG crea l'URL e rilascia
 * il precedente, alla distruzione del componente azzera il segnale. Da chiamare nel costruttore (contesto di iniezione).
 * Nel prerender non crea nulla: Node ha gli object URL, ma un «blob:nodedata:…» nell'HTML non si apre nel browser.
 */
export function bindSvgPreview(svg: () => string, target: WritableSignal<string | null>): void {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
  effect((onCleanup) => {
    const text = svg();
    if (!text) {
      target.set(null);
      return;
    }
    let url: string;
    try {
      url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    } catch {
      target.set(null);
      return;
    }
    target.set(url);
    onCleanup(() => URL.revokeObjectURL(url));
  });
  inject(DestroyRef).onDestroy(() => target.set(null));
}
