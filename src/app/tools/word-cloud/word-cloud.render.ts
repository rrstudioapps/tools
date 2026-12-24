// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Parti che richiedono il canvas del browser: non chiamarle durante il prerender.
import { BASELINE, FONTS, PALETTES, type Cloud, type Font, type Measure, type Palette } from './word-cloud';

const fontOf = (font: Font, size: number): string => `700 ${size}px ${FONTS[font]}`;

export function canvasMeasure(font: Font): Measure {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return (word, size) => word.length * size * 0.65;
  return (word, size) => {
    ctx.font = fontOf(font, size);
    return ctx.measureText(word).width;
  };
}

/** Disegna la nuvola al doppio delle dimensioni e la codifica in PNG. */
export function cloudToPng(cloud: Cloud, palette: Palette, font: Font, transparent: boolean): Promise<Blob> {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = cloud.width * scale;
  canvas.height = cloud.height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('canvas'));
  ctx.scale(scale, scale);
  if (!transparent) {
    ctx.fillStyle = PALETTES[palette].bg;
    ctx.fillRect(0, 0, cloud.width, cloud.height);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const w of cloud.words) {
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate((w.rotate * Math.PI) / 180);
    ctx.font = fontOf(font, w.size);
    ctx.fillStyle = w.color;
    ctx.fillText(w.word, 0, w.size * BASELINE);
    ctx.restore();
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'));
}
