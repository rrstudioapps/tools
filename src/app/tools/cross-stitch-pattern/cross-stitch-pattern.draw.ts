// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { type Page, type Pattern, inkFor } from './cross-stitch-pattern';

export type ChartStyle = 'both' | 'symbols' | 'colors';

/** Spazio per i numeri di riga e di colonna, in pixel. */
export const margin = (cell: number): number => Math.round(cell * 2.2);

/** Disegna un riquadro dello schema: punti, griglia con linee marcate ogni 10, numeri e segni di mezzeria. */
export function drawChart(ctx: CanvasRenderingContext2D, pattern: Pattern, page: Page, cell: number, style: ChartStyle): void {
  const m = margin(cell);
  const w = page.width * cell;
  const h = page.height * cell;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w + m + cell, h + m + cell);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${Math.round(cell * 0.75)}px sans-serif`;
  for (let y = 0; y < page.height; y++) {
    for (let x = 0; x < page.width; x++) {
      const i = pattern.cells[(page.y + y) * pattern.width + page.x + x];
      if (i < 0) continue;
      const t = pattern.threads[i];
      if (style !== 'symbols') {
        ctx.fillStyle = t.hex;
        ctx.fillRect(m + x * cell, m + y * cell, cell, cell);
      }
      if (style !== 'colors') {
        ctx.fillStyle = style === 'symbols' ? '#000000' : inkFor(t.rgb);
        ctx.fillText(t.symbol, m + (x + 0.5) * cell, m + (y + 0.55) * cell);
      }
    }
  }
  const line = (x1: number, y1: number, x2: number, y2: number, major: boolean) => {
    ctx.strokeStyle = major ? '#000000' : '#9a9a9a';
    ctx.lineWidth = major ? Math.max(2, cell / 7) : 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  for (let x = 0; x <= page.width; x++) {
    const n = page.x + x;
    line(m + x * cell, m, m + x * cell, m + h, n % 10 === 0 || n === pattern.width);
  }
  for (let y = 0; y <= page.height; y++) {
    const n = page.y + y;
    line(m, m + y * cell, m + w, m + y * cell, n % 10 === 0 || n === pattern.height);
  }
  ctx.fillStyle = '#000000';
  ctx.font = `${Math.round(cell * 0.7)}px sans-serif`;
  for (let x = 0; x <= page.width; x++) if ((page.x + x) % 10 === 0) ctx.fillText(String(page.x + x), m + x * cell, m - cell * 0.6);
  for (let y = 0; y <= page.height; y++) if ((page.y + y) % 10 === 0) ctx.fillText(String(page.y + y), m - cell, m + y * cell);
  // segni di mezzeria dello schema intero, sotto e a destra
  const cx = pattern.width / 2 - page.x;
  const cy = pattern.height / 2 - page.y;
  if (cx >= 0 && cx <= page.width) ctx.fillText('▲', m + cx * cell, m + h + cell / 2);
  if (cy >= 0 && cy <= page.height) ctx.fillText('◀', m + w + cell / 2, m + cy * cell);
}

export interface LegendRow {
  symbol: string;
  hex: string;
  text: string;
}

/** Schema intero con la legenda sotto, per il PNG. */
export function renderPng(pattern: Pattern, cell: number, style: ChartStyle, legend: LegendRow[]): HTMLCanvasElement {
  const m = margin(cell);
  const chartW = pattern.width * cell + m + cell;
  const chartH = pattern.height * cell + m + cell;
  const rowH = 24;
  const colW = 240;
  const width = Math.max(chartW, colW);
  const cols = Math.floor(width / colW);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = chartH + Math.ceil(legend.length / cols) * rowH + rowH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawChart(ctx, pattern, { x: 0, y: 0, width: pattern.width, height: pattern.height }, cell, style);
  ctx.textBaseline = 'middle';
  ctx.font = '14px sans-serif';
  legend.forEach((row, i) => {
    const x = (i % cols) * colW + 8;
    const y = chartH + Math.floor(i / cols) * rowH + rowH / 2;
    ctx.fillStyle = row.hex;
    ctx.fillRect(x, y - 9, 18, 18);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y - 9, 18, 18);
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.fillText(row.symbol, x + 32, y);
    ctx.textAlign = 'left';
    ctx.fillText(row.text, x + 46, y);
  });
  return canvas;
}
