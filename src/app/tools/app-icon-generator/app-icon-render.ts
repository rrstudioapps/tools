// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { place, type IconSettings, type IconSpec } from './app-icon-generator';

export interface SourceImage {
  /** L'immagine e, per le bitmap, le sue versioni dimezzate già calcolate. */
  levels: CanvasImageSource[];
  width: number;
  height: number;
  /** Un disegno vettoriale si ridisegna a ogni misura: niente dimezzamenti. */
  vector: boolean;
}

/** Versione ridotta a passi di metà finché resta almeno il doppio di quanto serve: evita le scalettature. */
function levelFor(src: SourceImage, ratio: number): { image: CanvasImageSource; factor: number } {
  let index = 0;
  while (!src.vector && ratio >= 2 ** (index + 1) && Math.min(src.width, src.height) >= 2 ** (index + 2)) {
    index++;
    if (!src.levels[index]) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(src.width / 2 ** index));
      canvas.height = Math.max(1, Math.round(src.height / 2 ** index));
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src.levels[index - 1], 0, 0, canvas.width, canvas.height);
      src.levels[index] = canvas;
    }
  }
  return { image: src.levels[index] ?? src.levels[0], factor: 1 / 2 ** index };
}

export function drawIcon(canvas: HTMLCanvasElement, spec: Pick<IconSpec, 'width' | 'height' | 'kind' | 'opaque'>, src: SourceImage, settings: IconSettings): CanvasRenderingContext2D {
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  const p = place(spec, src.width, src.height, settings);
  ctx.save();
  if (p.clip !== 'none') {
    ctx.beginPath();
    if (p.clip === 'circle') ctx.arc(spec.width / 2, spec.height / 2, spec.width / 2, 0, Math.PI * 2);
    else ctx.roundRect(0, 0, spec.width, spec.height, spec.width / 8);
    ctx.clip();
  }
  if (p.background) {
    ctx.fillStyle = p.background;
    ctx.fillRect(0, 0, spec.width, spec.height);
  }
  ctx.imageSmoothingQuality = 'high';
  const { image, factor } = levelFor(src, p.sw / p.dw);
  ctx.drawImage(image, p.sx * factor, p.sy * factor, p.sw * factor, p.sh * factor, p.dx, p.dy, p.dw, p.dh);
  ctx.restore();
  return ctx;
}
