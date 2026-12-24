// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { toPdfText } from '../invoice-generator/invoice-generator-pdf';
import type { Grid } from './sudoku-generator';

export const PER_PAGE = [1, 2, 4, 6] as const;
export type PerPage = (typeof PER_PAGE)[number];

export interface SudokuSheet {
  label: string;
  puzzle: Grid;
  solution: Grid;
}

export interface SudokuPdfModel {
  title: string;
  solutionsTitle: string;
  sheets: SudokuSheet[];
  perPage: PerPage;
  solutions: boolean;
}

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 36;
const INK = rgb(0.1, 0.1, 0.1);
const GIVEN_IN_SOLUTION = rgb(0.45, 0.45, 0.45);
/** Colonne e righe per pagina. */
const LAYOUT: Record<PerPage, [number, number]> = { 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3] };

export async function buildSudokuPdf(model: SudokuPdfModel): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(regular.getCharacterSet());
  const clean = (s: string) => toPdfText(s, allowed);
  doc.setTitle(model.title);

  const pages = (title: string, perPage: PerPage, solved: boolean): void => {
    const [columns, rows] = LAYOUT[perPage];
    const slotW = (A4[0] - MARGIN * 2) / columns;
    const slotH = (A4[1] - MARGIN * 2 - 30) / rows;
    let page: PDFPage | null = null;
    model.sheets.forEach((sheet, n) => {
      const slot = n % perPage;
      if (slot === 0) {
        page = doc.addPage(A4);
        page.drawText(clean(title), { x: MARGIN, y: A4[1] - MARGIN - 14, size: 16, font: bold, color: INK });
      }
      const side = Math.min(slotW - 16, slotH - 30);
      const x = MARGIN + (slot % columns) * slotW + (slotW - side) / 2;
      const top = A4[1] - MARGIN - 30 - Math.floor(slot / columns) * slotH;
      page!.drawText(clean(sheet.label), { x, y: top - 12, size: 9, font: regular, color: INK });
      drawGrid(page!, sheet, x, top - 18, side, solved, regular, bold);
    });
  };

  pages(model.title, model.perPage, false);
  if (model.solutions) pages(model.solutionsTitle, 6, true);
  return doc.save();
}

/** Nelle soluzioni le cifre di partenza sono in grassetto, le altre in chiaro. */
function drawGrid(page: PDFPage, sheet: SudokuSheet, x: number, top: number, side: number, solved: boolean, regular: PDFFont, bold: PDFFont): void {
  const cell = side / 9;
  for (let i = 0; i <= 9; i++) {
    const thickness = i % 3 === 0 ? 1.6 : 0.5;
    page.drawLine({ start: { x, y: top - i * cell }, end: { x: x + side, y: top - i * cell }, thickness, color: INK });
    page.drawLine({ start: { x: x + i * cell, y: top }, end: { x: x + i * cell, y: top - side }, thickness, color: INK });
  }
  const size = cell * 0.6;
  (solved ? sheet.solution : sheet.puzzle).forEach((v, i) => {
    if (!v) return;
    const given = sheet.puzzle[i] > 0;
    const font = given ? bold : regular;
    page.drawText(String(v), {
      x: x + (i % 9) * cell + (cell - font.widthOfTextAtSize(String(v), size)) / 2,
      y: top - Math.floor(i / 9) * cell - cell / 2 - size * 0.36,
      size,
      font,
      color: solved && !given ? GIVEN_IN_SOLUTION : INK,
    });
  });
}
