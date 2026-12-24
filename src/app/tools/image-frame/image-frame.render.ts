// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { FrameLayout, FrameSettings, Rect, gradientLine } from './image-frame';

function roundedPath(ctx: CanvasRenderingContext2D, r: Rect, radius: number): void {
  ctx.beginPath();
  ctx.moveTo(r.x + radius, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, radius);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, radius);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, radius);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, radius);
  ctx.closePath();
}

const context = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  return ctx;
};

/**
 * Disegna la cornice su `canvas`. L'immagine con bordo e angoli si prepara su un canvas a parte:
 * così l'ombra segue la sua sagoma, trasparenze comprese. Con `flatten` lo sfondo trasparente diventa bianco (JPG).
 */
export function drawFrame(canvas: HTMLCanvasElement, image: CanvasImageSource, l: FrameLayout, s: FrameSettings, flatten: boolean): void {
  const card = document.createElement('canvas');
  card.width = l.card.w;
  card.height = l.card.h;
  const c = context(card);
  if (l.image.x > l.card.x) {
    roundedPath(c, { x: 0, y: 0, w: l.card.w, h: l.card.h }, l.radius);
    c.fillStyle = s.borderColor;
    c.fill();
  }
  const inner = { x: l.image.x - l.card.x, y: l.image.y - l.card.y, w: l.image.w, h: l.image.h };
  roundedPath(c, inner, l.innerRadius);
  c.clip();
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, l.source.x, l.source.y, l.source.w, l.source.h, inner.x, inner.y, inner.w, inner.h);

  canvas.width = l.width;
  canvas.height = l.height;
  const ctx = context(canvas);
  if (s.background === 'gradient') {
    const g = gradientLine(s.angle, l.width, l.height);
    const fill = ctx.createLinearGradient(g.x0, g.y0, g.x1, g.y1);
    fill.addColorStop(0, s.color);
    fill.addColorStop(1, s.color2);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, l.width, l.height);
  } else if (s.background === 'color' || flatten) {
    ctx.fillStyle = s.background === 'color' ? s.color : '#fff';
    ctx.fillRect(0, 0, l.width, l.height);
  }
  if (l.shadowBlur > 0) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = l.shadowBlur;
    ctx.shadowOffsetY = l.shadowOffset;
  }
  ctx.drawImage(card, l.card.x, l.card.y);
  card.width = card.height = 0;
}
