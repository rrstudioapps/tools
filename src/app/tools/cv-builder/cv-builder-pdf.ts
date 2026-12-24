// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// PDF del curriculum: tre modelli sobri, testo selezionabile, più pagine.
import { PDFDocument, StandardFonts, rgb, type PDFImage } from 'pdf-lib';
import { base64ToBytes } from '../../shared/base64';
import { outline, type CvData, type CvLabels, type OutlineItem, type Template } from './cv-builder';
import { A4, INK, MUTED, RULE, pageNumbers, paragraph, renderBlocks, safeText, type Block, type TextStyle } from './pdf-flow';

interface Theme {
  serif: boolean;
  margin: number;
  name: number;
  body: number;
  centered: boolean;
  /** Larghezza della colonna delle date a sinistra (0 = le date stanno sotto il titolo). */
  dates: number;
  accent: ReturnType<typeof rgb>;
}

const THEMES: Record<Template, Theme> = {
  classic: { serif: true, margin: 52, name: 24, body: 11, centered: true, dates: 0, accent: INK },
  modern: { serif: false, margin: 48, name: 26, body: 10, centered: false, dates: 0, accent: rgb(0.09, 0.25, 0.45) },
  compact: { serif: false, margin: 40, name: 19, body: 9, centered: false, dates: 104, accent: INK },
};

const PHOTO_BOX = { w: 76, h: 96 };

export async function buildCvPdf(data: CvData, labels: CvLabels): Promise<{ bytes: Uint8Array; pages: number }> {
  const theme = THEMES[data.template];
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(theme.serif ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const bold = await doc.embedFont(theme.serif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(theme.serif ? StandardFonts.TimesRomanItalic : StandardFonts.HelveticaOblique);
  const t = safeText(font);
  const name = data.personal.name.trim();
  if (name) doc.setTitle(t(`CV ${name}`));
  doc.setProducer('rrstudio Tools');
  doc.setCreator('rrstudio Tools');

  const left = theme.margin;
  const width = A4.w - theme.margin * 2;
  const body: TextStyle = { font, size: theme.body };
  const small: TextStyle = { font: italic, size: theme.body - 0.5, color: MUTED };
  const blocks: Block[] = [];

  // --- intestazione: un solo blocco, con la foto in alto a destra ---
  let photo: PDFImage | null = null;
  if (data.photo) {
    const [head, b64] = data.photo.split(',', 2);
    const bytes = base64ToBytes(b64);
    photo = head.includes('image/png') ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  }
  const textWidth = photo ? width - PHOTO_BOX.w - 18 : width;
  const align = theme.centered ? 'center' : 'left';
  const at = { x: left, width: textWidth, align } as const;
  const headLines: Block[] = [
    ...paragraph(name, { font: bold, size: theme.name, color: theme.accent }, at),
    ...paragraph(data.personal.headline.trim(), { font, size: theme.body + 2 }, { ...at, gap: 2 }),
    ...paragraph(
      [data.personal.email, data.personal.phone, data.personal.city, data.personal.website].map((v) => v.trim()).filter(Boolean).join('  ·  '),
      { font, size: theme.body - 0.5, color: MUTED },
      { ...at, gap: 6 },
    ),
  ];
  const textHeight = headLines.reduce((sum, b) => sum + (b.gap ?? 0) + b.h, 0);
  const scale = photo ? Math.min(PHOTO_BOX.w / photo.width, PHOTO_BOX.h / photo.height) : 0;
  const headHeight = Math.max(textHeight, photo ? photo.height * scale : 0);
  if (headHeight > 0) {
    blocks.push({
      h: headHeight,
      draw: (page, top) => {
        let y = top;
        for (const b of headLines) {
          y -= b.gap ?? 0;
          b.draw(page, y);
          y -= b.h;
        }
        if (photo) {
          const w = photo.width * scale;
          const h = photo.height * scale;
          page.drawImage(photo, { x: left + width - w, y: top - h, width: w, height: h });
        }
      },
    });
  }

  // --- sezioni ---
  const sectionTitle = (title: string): Block => {
    const size = theme.body + 1;
    const text = safeText(bold)(title.toUpperCase());
    return {
      h: size + 10,
      gap: theme.dates ? 9 : 14,
      keep: true,
      draw: (page, top) => {
        const bar = data.template === 'modern';
        if (bar) page.drawRectangle({ x: left, y: top - size, width: 3.5, height: size, color: theme.accent });
        page.drawText(text, { x: left + (bar ? 9 : 0), y: top - size + 1, size, font: bold, color: theme.accent });
        if (!bar) page.drawLine({ start: { x: left, y: top - size - 3 }, end: { x: left + width, y: top - size - 3 }, thickness: 0.6, color: RULE });
      },
    };
  };

  const itemBlocks = (item: OutlineItem, first: boolean): Block[] => {
    const isEntry = item.head !== '' || item.sub !== '' || item.meta !== '';
    const gap = first ? 0 : isEntry ? (theme.dates ? 6 : 9) : 2;
    const x = left + theme.dates;
    const at = { x, width: width - theme.dates };
    const meta = theme.dates ? item.sub : [item.sub, item.meta].filter(Boolean).join('  ·  ');
    const head = paragraph(item.head, { font: bold, size: theme.body + 0.5 }, { ...at, keep: meta !== '' || item.text !== '' });
    const sub = paragraph(meta, small, { ...at, keep: item.text !== '' });
    const text = paragraph(item.text, body, { ...at, gap: isEntry ? 2 : 0 });
    let out = [...head, ...sub, ...text];
    if (theme.dates && item.meta) {
      // date nella colonna di sinistra, alla stessa altezza della prima riga della voce
      const dates = paragraph(item.meta, small, { x: left, width: theme.dates - 8 });
      const datesHeight = dates.reduce((sum, b) => sum + b.h, 0);
      const row = out[0];
      out = [
        {
          ...row,
          h: Math.max(row?.h ?? 0, datesHeight),
          draw: (page, top) => {
            row?.draw(page, top);
            let y = top;
            for (const d of dates) {
              d.draw(page, y);
              y -= d.h;
            }
          },
        },
        ...out.slice(1),
      ];
    }
    if (out.length) out[0] = { ...out[0], gap };
    return out;
  };

  for (const section of outline(data, labels)) {
    blocks.push(sectionTitle(section.title));
    section.items.forEach((item, i) => blocks.push(...itemBlocks(item, i === 0)));
  }
  blocks.push(...paragraph(data.footnote.trim(), { font, size: theme.body - 2, color: MUTED }, { x: left, width, gap: 18 }));

  const pages = renderBlocks(doc, blocks, theme.margin);
  pageNumbers(pages, name, font, theme.margin);
  return { bytes: await doc.save(), pages: pages.length };
}
