// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { type ResizerSettings, computePlan, exceedsLimits } from './image-resizer';

export interface ResizeOutput {
  blob: Blob;
  srcWidth: number;
  srcHeight: number;
  width: number;
  height: number;
}

/**
 * Decodifica (rispettando l'orientamento EXIF), ridimensiona su un canvas e ricodifica.
 * Il canvas non porta con sé i metadati: l'EXIF (GPS compreso) viene scartato.
 * Lancia Error('size') se l'uscita supera i limiti, Error('encode') se il formato non si può produrre.
 */
export async function resizeImage(file: Blob, s: ResizerSettings, mime: string): Promise<ResizeOutput> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const srcWidth = bitmap.width;
    const srcHeight = bitmap.height;
    const plan = computePlan(srcWidth, srcHeight, s);
    if (!plan) throw new Error('size');
    if (exceedsLimits(plan)) throw new Error('size');
    const canvas = document.createElement('canvas');
    canvas.width = plan.width;
    canvas.height = plan.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('encode');
    if (plan.pad || mime === 'image/jpeg') {
      ctx.fillStyle = s.background;
      ctx.fillRect(0, 0, plan.width, plan.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, plan.dx, plan.dy, plan.dw, plan.dh);
    const quality = mime === 'image/png' ? undefined : s.quality / 100;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
    // a tela rilasciata subito: la memoria dei canvas grandi non si libera da sola in fretta
    canvas.width = canvas.height = 0;
    if (!blob || blob.type !== mime) throw new Error('encode');
    return { blob, srcWidth, srcHeight, width: plan.width, height: plan.height };
  } finally {
    bitmap.close();
  }
}
