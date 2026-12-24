// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { toPdfText } from '../invoice-generator/invoice-generator-pdf';
import type { Card } from './bingo-card-generator';

export type PageFormat = 'a4' | 'letter';
const PAGE_SIZE: Record<PageFormat, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };
const MARGIN = 28;
const GAP = 14;
const HEADER = 14;
/** Colonne e righe di cartelle su un foglio, per numero di cartelle. */
export const LAYOUTS: Record<number, readonly [number, number]> = { 1: [1, 1], 2: [1, 2], 3: [1, 3], 4: [2, 2], 6: [2, 3] };

export interface CardsPdf {
  format: PageFormat;
  cards: readonly Card[];
  perPage: number;
  /** Intestazione di ogni cartella (indice da zero). */
  caption: (index: number) => string;
  freeLabel: string;
  /** Lettere sopra le colonne (bingo a 75). */
  heads: readonly string[] | null;
  /** Tombola: cartelle una sotto l'altra, larghe quanto il foglio. */
  wide: boolean;
}

/** Spezza il testo su più righe e riduce il corpo finché sta nella casella. */
export function fitText(text: string, width: number, height: number, maxSize: number, measure: (s: string, size: number) => number): { size: number; lines: string[] } {
  const words = text.split(' ');
  for (let size = maxSize; size > 4; size -= 0.5) {
    const lines: string[] = [];
    for (const word of words) {
      const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && measure(joined, size) <= width) lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    if (lines.length * size * 1.15 <= height && lines.every((l) => measure(l, size) <= width)) return { size, lines };
  }
  // ultima risorsa: corpo minimo e parole spezzate
  const lines: string[] = [''];
  for (const ch of text) {
    if (measure(lines[lines.length - 1] + ch, 4) > width) lines.push('');
    lines[lines.length - 1] += ch;
  }
  return { size: 4, lines };
}

export async function buildCardsPdf(o: CardsPdf): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(regular.getCharacterSet());
  const clean = (s: string) => toPdfText(s, allowed).replace(/\n/g, ' ');
  doc.setTitle('Bingo');
  doc.setProducer('rrstudio Tools');
  doc.setCreator('rrstudio Tools');
  const [pw, ph] = PAGE_SIZE[o.format];
  const black = rgb(0, 0, 0);
  const [across, down] = o.wide ? [1, o.perPage] : (LAYOUTS[o.perPage] ?? LAYOUTS[4]);
  const slotW = (pw - 2 * MARGIN - GAP * (across - 1)) / across;
  const slotH = (ph - 2 * MARGIN - GAP * (down - 1)) / down;
  let page = doc.addPage([pw, ph]);
  for (const [i, card] of o.cards.entries()) {
    if (i && i % o.perPage === 0) page = doc.addPage([pw, ph]);
    const n = i % o.perPage;
    const headRow = o.heads ? 1 : 0;
    const room = (slotH - HEADER) / (card.rows + headRow);
    const cw = o.wide ? slotW / card.cols : Math.min(slotW / card.cols, room);
    const ch = o.wide ? Math.min(cw * 0.9, room) : cw;
    const left = MARGIN + (n % across) * (slotW + GAP) + (slotW - cw * card.cols) / 2;
    const top = ph - MARGIN - Math.floor(n / across) * (slotH + GAP);
    const caption = clean(o.caption(i));
    const captionSize = Math.min(9, (9 * cw * card.cols) / regular.widthOfTextAtSize(caption, 9));
    page.drawText(caption, { x: left, y: top - 9, size: captionSize, font: regular, color: black });

    const centered = (text: string, col: number, rowTop: number, font: PDFFont, maxSize: number) => {
      const fit = fitText(text, cw - 6, ch - 4, maxSize, (s, size) => font.widthOfTextAtSize(s, size));
      const block = fit.lines.length * fit.size * 1.15;
      fit.lines.forEach((line, k) => {
        page.drawText(line, {
          x: left + col * cw + (cw - font.widthOfTextAtSize(line, fit.size)) / 2,
          y: rowTop - (ch - block) / 2 - fit.size * (0.9 + 1.15 * k),
          size: fit.size,
          font,
          color: black,
        });
      });
    };

    let gridTop = top - HEADER;
    if (o.heads) {
      o.heads.forEach((head, col) => centered(head, col, gridTop, bold, ch * 0.6));
      gridTop -= ch;
    }
    const numeric = card.cells.every((c) => /^\d*$/.test(c));
    for (const [k, value] of card.cells.entries()) {
      const col = k % card.cols;
      const rowTop = gridTop - Math.floor(k / card.cols) * ch;
      const blank = !value && k !== card.free;
      page.drawRectangle({
        x: left + col * cw, y: rowTop - ch, width: cw, height: ch,
        borderColor: black, borderWidth: 0.8,
        ...(blank ? { color: rgb(0.93, 0.93, 0.93) } : {}),
      });
      if (k === card.free) centered(clean(o.freeLabel), col, rowTop, bold, ch * 0.22);
      else if (value) centered(clean(value), col, rowTop, numeric ? bold : regular, numeric ? ch * 0.5 : Math.min(16, ch * 0.3));
    }
  }
  return doc.save();
}
