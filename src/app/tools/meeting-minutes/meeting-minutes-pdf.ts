// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// PDF del verbale: A4, testo selezionabile, tabella delle azioni con intestazione ripetuta.
import { PDFDocument, StandardFonts, type PDFPage } from 'pdf-lib';
import { A4, INK, MUTED, RULE, pageNumbers, paragraph, renderBlocks, safeText, type Block } from '../cv-builder/pdf-flow';
import { wrapText } from '../invoice-generator/invoice-generator-pdf';
import type { Action, MinutesDoc, MinutesLabels } from './meeting-minutes';

const MARGIN = 48;
const WIDTH = A4.w - MARGIN * 2;
/** Colonne della tabella delle azioni. */
const COL = { what: MARGIN, who: MARGIN + 290, due: A4.w - MARGIN - 66 };

export async function buildMinutesPdf(minutes: MinutesDoc, labels: MinutesLabels, signatures: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = safeText(font);
  doc.setTitle(safe([minutes.heading, minutes.title].filter(Boolean).join(' - ')));
  doc.setProducer('rrstudio Tools');
  doc.setCreator('rrstudio Tools');

  const at = { x: MARGIN, width: WIDTH } as const;
  const body = { font, size: 10.5 };
  const blocks: Block[] = [
    ...paragraph(minutes.heading.toUpperCase(), { font: bold, size: 9, color: MUTED }, { ...at, keep: true }),
    ...paragraph(minutes.title || minutes.heading, { font: bold, size: 20 }, { ...at, gap: 2 }),
    ...minutes.facts.flatMap((f, i) => paragraph(`${f.label}: ${f.value}`, body, { ...at, gap: i === 0 ? 10 : 0 })),
  ];

  const rule = (page: PDFPage, y: number) => page.drawLine({ start: { x: MARGIN, y }, end: { x: A4.w - MARGIN, y }, thickness: 0.6, color: RULE });
  const tableHead = {
    h: 20,
    draw: (page: PDFPage, top: number) => {
      const style = { y: top - 11, size: 9, font: bold, color: MUTED };
      const b = safeText(bold);
      page.drawText(b(labels.what), { x: COL.what, ...style });
      page.drawText(b(labels.who), { x: COL.who, ...style });
      page.drawText(b(labels.due), { x: COL.due, ...style });
      rule(page, top - 16);
    },
  };
  const measure = (s: string) => font.widthOfTextAtSize(s, 10);
  const actionRow = (a: Action): Block => {
    const what = wrapText(safe(a.what), COL.who - COL.what - 8, measure);
    const who = wrapText(safe(a.who), COL.due - COL.who - 8, measure);
    const h = Math.max(what.length, who.length) * 13 + 6;
    return {
      h,
      head: tableHead,
      draw: (page, top) => {
        const style = { size: 10, font, color: INK };
        what.forEach((s, i) => page.drawText(s, { x: COL.what, y: top - 12 - i * 13, ...style }));
        who.forEach((s, i) => page.drawText(s, { x: COL.who, y: top - 12 - i * 13, ...style }));
        page.drawText(safe(a.due), { x: COL.due, y: top - 12, ...style });
        rule(page, top - h);
      },
    };
  };

  for (const s of minutes.sections) {
    blocks.push(...paragraph(s.title, { font: bold, size: 12 }, { ...at, gap: 14, keep: true }));
    if (s.kind === 'text') {
      blocks.push(...paragraph(s.text, body, { ...at, gap: 4 }));
    } else if (s.kind === 'actions') {
      blocks.push({ ...tableHead, gap: 4, keep: true });
      blocks.push(...s.rows.map(actionRow));
    } else {
      s.items.forEach((item, i) => {
        const marker = s.kind === 'numbered' ? `${i + 1}.` : '•';
        const rows = paragraph(item, body, { x: MARGIN + 18, width: WIDTH - 18, gap: i === 0 ? 4 : 2 });
        const first = rows[0];
        if (first) {
          rows[0] = {
            ...first,
            draw: (page, top) => {
              page.drawText(marker, { x: MARGIN, y: top - body.size, size: body.size, font, color: INK });
              first.draw(page, top);
            },
          };
        }
        blocks.push(...rows);
      });
    }
  }

  if (signatures) {
    blocks.push({
      h: 40,
      gap: 40,
      draw: (page, top) => {
        [labels.chair, labels.secretary].forEach((label, i) => {
          const x = i === 0 ? MARGIN : A4.w - MARGIN - 210;
          page.drawLine({ start: { x, y: top - 22 }, end: { x: x + 210, y: top - 22 }, thickness: 0.6, color: INK });
          page.drawText(safe(label), { x, y: top - 34, size: 9, font, color: MUTED });
        });
      },
    });
  }

  const pages = renderBlocks(doc, blocks, MARGIN);
  pageNumbers(pages, minutes.title, font, MARGIN);
  return doc.save();
}
