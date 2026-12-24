// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { toPdfText } from '../invoice-generator/invoice-generator-pdf';

export interface ShiftPdfModel {
  title: string;
  personHeading: string;
  totalHeading: string;
  /** Intestazioni dei giorni su due righe (giorno della settimana e data): in una sola non ci stanno. */
  days: [string, string][];
  rows: { person: string; cells: string[]; total: string }[];
  /** Una riga per turno: codice, nome e orario. */
  legend: string[];
}

const A4 = [841.89, 595.28] as const;
const MARGIN = 28;
const NAME_WIDTH = 120;
const TOTAL_WIDTH = 52;
const ROW = 18;
/** Giorni per pagina: un mese sta in due blocchi. */
export const DAYS_PER_PAGE = 16;

/** Taglia il testo finché sta nella larghezza. */
function fit(text: string, width: number, size: number, font: PDFFont): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let out = text;
  while (out && font.widthOfTextAtSize(out + '…', size) > width) out = out.slice(0, -1);
  return out + '…';
}

export async function buildShiftPdf(model: ShiftPdfModel): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(model.title);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(regular.getCharacterSet());
  const clean = (s: string) => toPdfText(s.normalize('NFC'), allowed).replace(/\n/g, ' ');
  const line = rgb(0.6, 0.6, 0.6);
  const ink = rgb(0.1, 0.1, 0.1);
  const usable = A4[0] - 2 * MARGIN;
  const cell = (usable - NAME_WIDTH - TOTAL_WIDTH) / DAYS_PER_PAGE;
  const perPage = Math.floor((A4[1] - 2 * MARGIN - 30) / ROW) - 2;

  let page = doc.addPage([A4[0], A4[1]]);
  let y = A4[1] - MARGIN;
  const text = (s: string, x: number, width: number, font: PDFFont, size = 9) =>
    page.drawText(fit(clean(s), width - 6, size, font), { x: x + 3, y: y - ROW + 5.5, size, font, color: ink });
  const rule = (x1: number, y1: number, x2: number, y2: number) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.5, color: line });
  let fresh = true;
  const newPage = () => {
    if (!fresh) page = doc.addPage([A4[0], A4[1]]);
    fresh = false;
    y = A4[1] - MARGIN;
    text(model.title, MARGIN - 3, usable, bold, 13);
    y -= 30;
  };

  for (let from = 0; from < model.days.length; from += DAYS_PER_PAGE) {
    const days = model.days.slice(from, from + DAYS_PER_PAGE);
    const last = from + DAYS_PER_PAGE >= model.days.length;
    const width = NAME_WIDTH + days.length * cell + (last ? TOTAL_WIDTH : 0);
    for (let p = 0; p < model.rows.length; p += perPage) {
      newPage();
      const rows = model.rows.slice(p, p + perPage);
      const top = y;
      const draw = (name: string, cells: string[], total: string, font: PDFFont) => {
        rule(MARGIN, y, MARGIN + width, y);
        text(name, MARGIN, NAME_WIDTH, font);
        cells.forEach((c, i) => text(c, MARGIN + NAME_WIDTH + i * cell, cell, font, 8));
        if (last) text(total, MARGIN + NAME_WIDTH + days.length * cell, TOTAL_WIDTH, font);
        y -= ROW;
      };
      draw(model.personHeading, days.map((d) => d[0]), model.totalHeading, bold);
      draw('', days.map((d) => d[1]), '', bold);
      for (const row of rows) draw(row.person, row.cells.slice(from, from + DAYS_PER_PAGE), row.total, regular);
      rule(MARGIN, y, MARGIN + width, y);
      const xs = [0, ...days.map((_, i) => NAME_WIDTH + i * cell), NAME_WIDTH + days.length * cell, width];
      for (const x of new Set(xs)) rule(MARGIN + x, top, MARGIN + x, y);
    }
  }
  // legenda dei turni sotto l'ultima tabella
  y -= 8;
  for (const entry of model.legend) {
    if (y - 13 < MARGIN) newPage();
    text(entry, MARGIN - 3, usable, regular);
    y -= 13;
  }
  return doc.save();
}
