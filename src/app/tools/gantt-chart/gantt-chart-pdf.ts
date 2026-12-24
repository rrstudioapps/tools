// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb, type PDFPage } from 'pdf-lib';
import { toPdfText } from '../invoice-generator/invoice-generator-pdf';
import { COLORS, PDF_PAGE, buildScene, pdfLayout, type Scene, type SceneOptions, type Task } from './gantt-chart';

function color(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return rgb(r, g, b);
}

/** Grafico su A4 orizzontale a scala leggibile: righe e tempo su più pagine, con intestazione e nomi ripetuti. */
export async function buildGanttPdf(tasks: readonly Task[], options: SceneOptions, title: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(regular.getCharacterSet());
  const { scale, pages } = pdfLayout(tasks, options.view);

  const draw = (page: PDFPage, scene: Scene): void => {
    const px = (x: number) => PDF_PAGE.margin + x * scale;
    const py = (y: number) => PDF_PAGE.height - PDF_PAGE.margin - y * scale;
    for (const s of scene.shapes) {
      const c = color(COLORS[s.role]);
      if (s.kind === 'rect') page.drawRectangle({ x: px(s.x), y: py(s.y + s.h), width: s.w * scale, height: s.h * scale, color: c });
      else if (s.kind === 'line') page.drawLine({ start: { x: px(s.x1), y: py(s.y1) }, end: { x: px(s.x2), y: py(s.y2) }, thickness: 0.6 * scale, color: c });
      else if (s.kind === 'text') page.drawText(toPdfText(s.text.normalize('NFC'), allowed), { x: px(s.x), y: py(s.y), size: s.size * scale, font: s.bold ? bold : regular, color: c });
      else {
        // drawSvgPath ha l'asse y verso il basso a partire dal punto dato
        const path = 'M' + s.points.map(([x, y]) => `${x * scale} ${y * scale}`).join(' L') + ' Z';
        page.drawSvgPath(path, { x: px(0), y: py(0), color: c, borderWidth: 0 });
      }
    }
  };

  for (const page of pages) draw(doc.addPage([PDF_PAGE.width, PDF_PAGE.height]), buildScene(tasks, { ...options, ...page }));
  return doc.save();
}
