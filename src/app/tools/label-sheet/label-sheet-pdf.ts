// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { toPdfText } from '../invoice-generator/invoice-generator-pdf';
import {
  MM_PER_PT, PAGES, labelOrigin, layoutLabel,
  type Bars, type Metrics, type Placement, type Sheet, type Style,
} from './label-sheet';

function metricsFor(regular: PDFFont, bold: PDFFont): Metrics {
  const allowed = new Set(regular.getCharacterSet());
  return {
    width: (text, size, isBold) => (isBold ? bold : regular).widthOfTextAtSize(text, size),
    clean: (text) => toPdfText(text, allowed).replace(/\n/g, ' '),
  };
}

async function embed(doc: PDFDocument): Promise<[PDFFont, PDFFont]> {
  return [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
}

/** Le misure esatte dei font del PDF, per far coincidere l'anteprima. */
export async function loadMetrics(): Promise<Metrics> {
  const [regular, bold] = await embed(await PDFDocument.create());
  return metricsFor(regular, bold);
}

export interface PdfOptions {
  sheet: Sheet;
  style: Style;
  offsetX: number;
  offsetY: number;
  /** Contorno di ogni etichetta (per la prova di stampa su carta semplice). */
  outline: boolean;
}

export async function buildLabelPdf(placed: readonly Placement[], o: PdfOptions, bars: Bars | null): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const [regular, bold] = await embed(doc);
  const metrics = metricsFor(regular, bold);
  doc.setTitle('Labels');
  doc.setProducer('rrstudio Tools');
  doc.setCreator('rrstudio Tools');
  const pt = (mm: number) => mm / MM_PER_PT;
  const { w, h } = PAGES[o.sheet.page];
  const black = rgb(0, 0, 0);
  const sheets = placed.length ? placed[placed.length - 1].sheet + 1 : 0;
  const pages = Array.from({ length: sheets }, () => doc.addPage([pt(w), pt(h)]));
  for (const p of placed) {
    const page = pages[p.sheet];
    const origin = labelOrigin(o.sheet, p.col, p.row, o.offsetX, o.offsetY);
    if (o.outline) {
      page.drawRectangle({
        x: pt(origin.x), y: pt(h - origin.y - o.sheet.h), width: pt(o.sheet.w), height: pt(o.sheet.h),
        borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.3,
      });
    }
    const layout = layoutLabel(p.label, o.sheet, o.style, metrics, bars);
    for (const r of layout.rects) {
      page.drawRectangle({ x: pt(origin.x + r.x), y: pt(h - origin.y - r.y - r.h), width: pt(r.w), height: pt(r.h), color: black });
    }
    for (const l of layout.lines) {
      page.drawText(l.text, { x: pt(origin.x + l.x), y: pt(h - origin.y - l.y), size: l.size, font: l.bold ? bold : regular, color: black });
    }
  }
  return doc.save();
}
