// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { toPdfText } from '../invoice-generator/invoice-generator-pdf';

export type PageFormat = 'a4' | 'letter';
const PAGE_SIZE: Record<PageFormat, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };
const MARGIN = 40;

export interface GridCell {
  x: number;
  y: number;
  letter: string;
  number: number;
  /** Lettera di una parola nascosta (evidenziata nella soluzione del crucipuzzle). */
  used: boolean;
}
export interface PdfSection {
  heading: string;
  items: string[];
}
export interface PuzzlePdf {
  format: PageFormat;
  title: string;
  solutionTitle: string;
  width: number;
  height: number;
  cells: GridCell[];
  /** `letters`: crucipuzzle (lettere sempre visibili); `boxes`: cruciverba (caselle vuote e numerate). */
  kind: 'letters' | 'boxes';
  sections: PdfSection[];
  solution: boolean;
}

/** Spezza il testo in righe che stanno nella larghezza (le parole troppo lunghe vengono tagliate). */
export function wrapText(text: string, fits: (s: string) => boolean): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (fits(joined)) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    while (word.length > 1 && !fits(word)) {
      let n = word.length - 1;
      while (n > 1 && !fits(word.slice(0, n))) n--;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildPuzzlePdf(o: PuzzlePdf): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(regular.getCharacterSet());
  const clean = (s: string) => toPdfText(s, allowed).replace(/\n/g, ' ');
  doc.setTitle(o.title);
  doc.setProducer('rrstudio Tools');
  doc.setCreator('rrstudio Tools');
  const [pw, ph] = PAGE_SIZE[o.format];
  const black = rgb(0, 0, 0);

  const center = (page: PDFPage, text: string, cx: number, y: number, size: number, font: PDFFont, color = black) =>
    page.drawText(text, { x: cx - font.widthOfTextAtSize(text, size) / 2, y, size, font, color });

  /** Disegna titolo e griglia; restituisce la quota sotto la griglia. */
  const drawGrid = (page: PDFPage, title: string, solved: boolean): number => {
    let text = clean(title);
    while (text.length > 1 && bold.widthOfTextAtSize(text, 16) > pw - 2 * MARGIN) text = text.slice(0, -1);
    center(page, text, pw / 2, ph - MARGIN - 12, 16, bold);
    const side = Math.min(30, (pw - 2 * MARGIN) / o.width, (ph * 0.55) / o.height);
    const left = (pw - side * o.width) / 2;
    const top = ph - MARGIN - 30;
    for (const c of o.cells) {
      const x = left + c.x * side;
      const y = top - (c.y + 1) * side;
      if (o.kind === 'boxes') {
        page.drawRectangle({ x, y, width: side, height: side, borderColor: black, borderWidth: 0.7 });
        if (c.number) page.drawText(String(c.number), { x: x + 1.5, y: y + side - side * 0.28 - 0.5, size: side * 0.28, font: regular, color: black });
        if (solved) center(page, c.letter, x + side / 2, y + side * 0.2, side * 0.55, bold);
      } else {
        const marked = solved && c.used;
        if (marked) page.drawRectangle({ x, y, width: side, height: side, color: rgb(0.82, 0.82, 0.82) });
        center(page, c.letter, x + side / 2, y + side * 0.28, side * 0.62, marked ? bold : regular, solved && !c.used ? rgb(0.55, 0.55, 0.55) : black);
      }
    }
    if (o.kind === 'letters') {
      page.drawRectangle({ x: left - 3, y: top - side * o.height - 3, width: side * o.width + 6, height: side * o.height + 6, borderColor: black, borderWidth: 0.8 });
    }
    return top - side * o.height - 26;
  };

  // parole (quattro colonne) o definizioni (due), con pagine aggiuntive se serve
  let page = doc.addPage([pw, ph]);
  let top = drawGrid(page, o.title, false);
  const columns = o.kind === 'letters' ? 4 : 2;
  const gap = 16;
  const colWidth = (pw - 2 * MARGIN - gap * (columns - 1)) / columns;
  const size = 10;
  const leading = 13;
  let column = 0;
  let y = top;
  const room = (height: number) => {
    if (y - height >= MARGIN) return;
    column++;
    if (column === columns) {
      page = doc.addPage([pw, ph]);
      column = 0;
      top = ph - MARGIN - 12;
    }
    y = top;
  };
  for (const section of o.sections) {
    if (section.heading) {
      room(leading * 2);
      page.drawText(clean(section.heading), { x: MARGIN + column * (colWidth + gap), y, size: 11, font: bold, color: black });
      y -= leading + 2;
    }
    for (const item of section.items) {
      const lines = wrapText(clean(item), (s) => regular.widthOfTextAtSize(s, size) <= colWidth);
      room((lines.length - 1) * leading);
      for (const line of lines) {
        page.drawText(line, { x: MARGIN + column * (colWidth + gap), y, size, font: regular, color: black });
        y -= leading;
      }
    }
    y -= 6;
  }
  if (o.solution) drawGrid(doc.addPage([pw, ph]), o.solutionTitle, true);
  return doc.save();
}
