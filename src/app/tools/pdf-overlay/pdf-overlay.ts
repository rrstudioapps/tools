// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFArray, PDFName, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState, type PDFPage } from 'pdf-lib';
import { openForEdit } from '../pdf-common/pdf-file';

/**
 * Sovrappone (o mette sotto) una pagina di un PDF alle pagine di un altro. Il documento di base si modifica sul posto,
 * così link, note e moduli restano; la pagina da aggiungere è un oggetto grafico (embedPage), quindi resta vettoriale.
 * Le rotazioni (/Rotate) di entrambe le pagine sono quelle che si vedono nel lettore.
 */

export type Layer = 'under' | 'over';
export type PageChoice = 'all' | 'first' | 'others';
export type Fit = 'fit' | 'center';

export interface OverlayOptions {
  layer: Layer;
  pages: PageChoice;
  fit: Fit;
  /** Pagina del PDF da aggiungere, da 1. */
  stampPage: number;
}

export const MAX_PAGES = 1000;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Matrice PDF [a b c d e f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [number, number, number, number, number, number];

/** Prima `m`, poi `n`. */
export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];

export const normalizeRotation = (angle: number): 0 | 90 | 180 | 270 => ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;

/** Indici (da 0) delle pagine su cui applicare. */
export function targetPages(total: number, which: PageChoice): number[] {
  const all = Array.from({ length: total }, (_, i) => i);
  return which === 'all' ? all : which === 'first' ? all.slice(0, 1) : all.slice(1);
}

/**
 * Matrice che porta una pagina `w`×`h` (coordinate proprie, rotazione `stampRot`) nello spazio della pagina di base
 * (riquadro visibile `base`, rotazione `baseRot`), centrata come la si vede e, con `fit`, grande il più possibile.
 */
export function placement(base: Box, baseRot: number, w: number, h: number, stampRot: number, fit: Fit): Matrix {
  const br = normalizeRotation(baseRot);
  const sr = normalizeRotation(stampRot);
  const [vw, vh] = br % 180 ? [base.height, base.width] : [base.width, base.height];
  const [sw, sh] = sr % 180 ? [h, w] : [w, h];
  const scale = fit === 'fit' ? Math.min(vw / sw, vh / sh) : 1;
  // pagina da aggiungere: coordinate proprie → come si vede
  const upright: Record<number, Matrix> = { 0: [1, 0, 0, 1, 0, 0], 90: [0, -1, 1, 0, 0, w], 180: [-1, 0, 0, -1, w, h], 270: [0, 1, -1, 0, h, 0] };
  // pagina di base: come si vede → coordinate proprie
  const back: Record<number, Matrix> = {
    0: [1, 0, 0, 1, 0, 0],
    90: [0, 1, -1, 0, base.width, 0],
    180: [-1, 0, 0, -1, base.width, base.height],
    270: [0, -1, 1, 0, 0, base.height],
  };
  const center: Matrix = [scale, 0, 0, scale, (vw - scale * sw) / 2, (vh - scale * sh) / 2];
  const origin: Matrix = [1, 0, 0, 1, base.x, base.y];
  return multiply(multiply(multiply(upright[sr], center), back[br]), origin);
}

/** Parte visibile della pagina: CropBox dentro la MediaBox. */
export function visibleBox(page: PDFPage): Box {
  const norm = (b: Box) => ({
    x0: Math.min(b.x, b.x + b.width),
    y0: Math.min(b.y, b.y + b.height),
    x1: Math.max(b.x, b.x + b.width),
    y1: Math.max(b.y, b.y + b.height),
  });
  const m = norm(page.getMediaBox());
  const c = norm(page.getCropBox());
  const x = Math.max(m.x0, c.x0);
  const y = Math.max(m.y0, c.y0);
  const width = Math.min(m.x1, c.x1) - x;
  const height = Math.min(m.y1, c.y1) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : { x: m.x0, y: m.y0, width: m.x1 - m.x0, height: m.y1 - m.y0 };
}

export type OverlayError = 'tooMany' | 'noTarget' | 'stampPage' | 'blankStamp';
export type OverlayResult = { ok: true; bytes: Uint8Array; count: number } | { ok: false; error: OverlayError };

/** Crea il PDF. Con `preview` tiene solo la prima pagina modificata (per l'anteprima). */
export async function buildOverlay(baseBytes: Uint8Array, stampBytes: Uint8Array, o: OverlayOptions, preview = false): Promise<OverlayResult> {
  const doc = await openForEdit(baseBytes);
  const total = doc.getPageCount();
  if (total > MAX_PAGES) return { ok: false, error: 'tooMany' };
  const targets = targetPages(total, o.pages);
  if (targets.length === 0) return { ok: false, error: 'noTarget' };
  const stampDoc = await openForEdit(stampBytes);
  if (!Number.isInteger(o.stampPage) || o.stampPage < 1 || o.stampPage > stampDoc.getPageCount()) return { ok: false, error: 'stampPage' };
  const stamp = stampDoc.getPage(o.stampPage - 1);
  if (!stamp.node.Contents()) return { ok: false, error: 'blankStamp' };

  const box = visibleBox(stamp);
  const form = await doc.embedPage(stamp, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height });
  const rotation = stamp.getRotation().angle;
  const ctx = doc.context;
  const used = preview ? targets.slice(0, 1) : targets;
  for (const i of used) {
    const page = doc.getPage(i);
    page.node.normalize(); // contenuto originale racchiuso fra q e Q
    const name = page.node.newXObject('Overlay', form.ref);
    const m = placement(visibleBox(page), page.getRotation().angle, box.width, box.height, rotation, o.fit);
    const ref = ctx.register(ctx.contentStream([pushGraphicsState(), concatTransformationMatrix(...m), drawObject(name), popGraphicsState()]));
    const old = page.node.Contents();
    const list = old instanceof PDFArray ? old.asArray() : [];
    // un array nuovo: quello esistente può essere condiviso fra più pagine
    page.node.set(PDFName.of('Contents'), ctx.obj(o.layer === 'under' ? [ref, ...list] : [...list, ref]));
  }
  if (preview) for (let i = total - 1; i >= 0; i--) if (i !== used[0]) doc.removePage(i);
  return { ok: true, bytes: await doc.save(), count: used.length };
}
