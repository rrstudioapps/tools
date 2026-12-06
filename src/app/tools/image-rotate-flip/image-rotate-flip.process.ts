// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { type Transform, canvasTransform } from './image-rotate-flip';

/** Tetto sull'area dell'immagine: oltre si rischia di esaurire la memoria del browser. */
export const MAX_AREA = 64_000_000;

export interface TransformOutput {
  blob: Blob;
  srcWidth: number;
  srcHeight: number;
  width: number;
  height: number;
}

/**
 * Decodifica (rispettando l'orientamento EXIF), applica la trasformazione su un canvas e ricodifica.
 * Il canvas non porta con sé i metadati: l'EXIF (GPS compreso) viene scartato.
 * Lancia Error('size') se l'immagine è troppo grande, Error('encode') se il formato non si può produrre.
 */
export async function transformImage(file: Blob, t: Transform, mime: string, quality: number, background: string): Promise<TransformOutput> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const srcWidth = bitmap.width;
    const srcHeight = bitmap.height;
    if (srcWidth * srcHeight > MAX_AREA) throw new Error('size');
    const c = canvasTransform(srcWidth, srcHeight, t);
    const canvas = document.createElement('canvas');
    canvas.width = c.width;
    canvas.height = c.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('encode');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.setTransform(c.a, c.b, c.c, c.d, c.e, c.f);
    ctx.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, mime, mime === 'image/png' ? undefined : quality / 100),
    );
    // a tela rilasciata subito: la memoria dei canvas grandi non si libera da sola in fretta
    canvas.width = canvas.height = 0;
    if (!blob || blob.type !== mime) throw new Error('encode');
    return { blob, srcWidth, srcHeight, width: c.width, height: c.height };
  } finally {
    bitmap.close();
  }
}
