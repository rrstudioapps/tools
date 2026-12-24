// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Disegno su canvas e PDF: solo nel browser (il canvas non esiste durante il prerender).
import { PDFDocument, rgb } from 'pdf-lib';
import { DPI, type Guides, type Layout, type Rect, cutLines, mmToPt, mmToPx, setJpegDpi } from './photo-print-sheet';

const GUIDE_COLOR = '#777777';
const LINE_MM = 0.2;

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/** Disegna il foglio sul canvas, con `scale` pixel per millimetro. */
export function drawSheet(canvas: HTMLCanvasElement, photo: CanvasImageSource, crop: Rect, layout: Layout, guides: Guides, scale: number): void {
  canvas.width = Math.round(layout.sheetW * scale);
  canvas.height = Math.round(layout.sheetH * scale);
  const ctx = context(canvas);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const line = Math.max(1, Math.round(LINE_MM * scale));
  ctx.fillStyle = GUIDE_COLOR;
  if (guides === 'marks') {
    const { xs, ys } = cutLines(layout.cells);
    for (const x of xs) ctx.fillRect(Math.round(x * scale - line / 2), 0, line, canvas.height);
    for (const y of ys) ctx.fillRect(0, Math.round(y * scale - line / 2), canvas.width, line);
  }
  for (const c of layout.cells) {
    const x = Math.round(c.x * scale);
    const y = Math.round(c.y * scale);
    const w = Math.round(c.w * scale);
    const h = Math.round(c.h * scale);
    // fondo bianco sotto le immagini trasparenti
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.drawImage(photo, crop.x, crop.y, crop.w, crop.h, x, y, w, h);
    if (guides === 'border') {
      ctx.strokeStyle = GUIDE_COLOR;
      ctx.lineWidth = line;
      ctx.strokeRect(x, y, w, h);
    }
  }
}

async function jpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
  if (!blob) throw new Error('encode');
  return setJpegDpi(new Uint8Array(await blob.arrayBuffer()), DPI);
}

/** Foglio intero a 300 dpi come JPEG. */
export async function sheetJpeg(photo: CanvasImageSource, crop: Rect, layout: Layout, guides: Guides): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  try {
    drawSheet(canvas, photo, crop, layout, guides, mmToPx(1000) / 1000);
    return await jpegBytes(canvas);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

/** PDF con la pagina della misura del foglio: la foto è incorporata una volta sola, le guide sono vettoriali. */
export async function sheetPdf(photo: CanvasImageSource, crop: Rect, layout: Layout, guides: Guides): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  let bytes: Uint8Array;
  try {
    const { w, h } = layout.cells[0];
    canvas.width = mmToPx(w);
    canvas.height = mmToPx(h);
    const ctx = context(canvas);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);
    bytes = await jpegBytes(canvas);
  } finally {
    canvas.width = canvas.height = 0;
  }
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([mmToPt(layout.sheetW), mmToPt(layout.sheetH)]);
  const image = await pdf.embedJpg(bytes);
  const gray = rgb(0.47, 0.47, 0.47);
  const thickness = mmToPt(LINE_MM);
  const top = page.getHeight();
  if (guides === 'marks') {
    const { xs, ys } = cutLines(layout.cells);
    for (const x of xs) page.drawLine({ start: { x: mmToPt(x), y: 0 }, end: { x: mmToPt(x), y: top }, thickness, color: gray });
    for (const y of ys) page.drawLine({ start: { x: 0, y: top - mmToPt(y) }, end: { x: page.getWidth(), y: top - mmToPt(y) }, thickness, color: gray });
  }
  for (const c of layout.cells) {
    const box = { x: mmToPt(c.x), y: top - mmToPt(c.y + c.h), width: mmToPt(c.w), height: mmToPt(c.h) };
    page.drawImage(image, box);
    if (guides === 'border') page.drawRectangle({ ...box, borderColor: gray, borderWidth: thickness });
  }
  return pdf.save();
}
