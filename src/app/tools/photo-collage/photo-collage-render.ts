// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { canvasSize, computeCells, cornerRadius, effectiveLayout, gapPixels, placePhoto, type CollageSettings } from './photo-collage';

/** Decodifica l'immagine applicando l'orientamento EXIF. */
export function loadBitmap(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: 'from-image' });
}

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Disegna il collage sull'intera tela (w×h già impostate sul canvas). */
export function paintCollage(ctx: CanvasRenderingContext2D, w: number, h: number, bitmaps: readonly ImageBitmap[], s: CollageSettings): void {
  ctx.fillStyle = s.bg;
  ctx.fillRect(0, 0, w, h);
  const cells = computeCells(effectiveLayout(s.layout, bitmaps.length), bitmaps.length, w, h, gapPixels(w, h, s.gap));
  ctx.imageSmoothingQuality = 'high';
  cells.forEach((cell, i) => {
    const bmp = bitmaps[i];
    const p = placePhoto(bmp.width, bmp.height, cell, s.fit);
    ctx.save();
    // nel «contieni» gli angoli arrotondati seguono la foto, non la cella
    const box = s.fit === 'fill' ? cell : { x: p.dx, y: p.dy, w: p.dw, h: p.dh };
    roundedPath(ctx, box.x, box.y, box.w, box.h, cornerRadius(w, h, s.radius, box));
    ctx.clip();
    ctx.drawImage(bmp, p.sx, p.sy, p.sw, p.sh, p.dx, p.dy, p.dw, p.dh);
    ctx.restore();
  });
}

/** Anteprima a schermo: stessa resa dell'esportazione ma con il lato lungo ridotto. */
export function drawPreview(canvas: HTMLCanvasElement, bitmaps: readonly ImageBitmap[], s: CollageSettings, previewSide: number): void {
  const { w, h } = canvasSize(s.ratio, previewSide);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) paintCollage(ctx, w, h, bitmaps, s);
}

/** Esporta il collage alla dimensione richiesta. Il blob può avere un tipo diverso se il browser non sa codificare il formato. */
export async function exportCollage(bitmaps: readonly ImageBitmap[], s: CollageSettings, side: number, mime: string, quality: number): Promise<Blob> {
  const { w, h } = canvasSize(s.ratio, side);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  paintCollage(ctx, w, h, bitmaps, s);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, quality / 100));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('encode');
  return blob;
}
