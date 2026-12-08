// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { pngLayout } from './ascii-art-text';

const FONT_STACK = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';

/** Disegna l'ASCII art su un canvas con font a spaziatura fissa (nero su bianco) e lo codifica in PNG. */
export async function artToPng(text: string, columns: number, rows: number): Promise<Blob> {
  const fontPx = 16;
  const lineH = Math.round(fontPx * 1.15);
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) throw new Error('canvas');
  measure.font = `${fontPx}px ${FONT_STACK}`;
  const cellW = measure.measureText('M').width;
  const pad = 16;
  const { w, h, scale } = pngLayout(columns, rows, cellW, lineH, pad);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#111111';
  ctx.font = `${fontPx}px ${FONT_STACK}`;
  ctx.textBaseline = 'top';
  text.split('\n').forEach((line, i) => {
    // un carattere alla volta in una griglia fissa: anche i riempimenti più larghi restano allineati
    Array.from(line).forEach((ch, c) => {
      if (ch !== ' ') ctx.fillText(ch, pad + c * cellW, pad + i * lineH);
    });
  });
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  canvas.width = 0;
  canvas.height = 0;
  if (!blob) throw new Error('encode');
  return blob;
}
