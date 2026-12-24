// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// PDF di ricevute e note spese: A4, testo selezionabile. Non è un documento fiscale.
import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { A4, INK, MUTED, RULE, pageNumbers, paragraph, renderBlocks, safeText, type Block } from '../cv-builder/pdf-flow';
import { formatDate, formatMoney, type Currency, type Lang } from '../invoice-generator/invoice-generator';
import { wrapText } from '../invoice-generator/invoice-generator-pdf';
import { amountInWords, formatKm, formatRate, type Category, type ExpenseInput, type ExpenseReport, type ReceiptInput } from './receipt-expense-report';

const MARGIN = 48;
const WIDTH = A4.w - MARGIN * 2;

export interface ReceiptLabels {
  title: string;
  number: string;
  date: string;
  from: string;
  to: string;
  sum: string;
  words: string;
  reason: string;
  payment: string;
  /** Nome del metodo di pagamento scelto; vuoto se non indicato. */
  method: string;
  signature: string;
  disclaimer: string;
}

export interface ExpenseLabels {
  title: string;
  number: string;
  date: string;
  person: string;
  header: readonly [string, string, string, string, string];
  categories: Record<Category, string>;
  total: string;
  advance: string;
  refund: string;
  giveBack: string;
  /** Contiene {km} e {rate}. */
  mileage: string;
  signature: string;
  approval: string;
  disclaimer: string;
}

async function setup(title: string) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(safeText(font)(title));
  doc.setProducer('rrstudio Tools');
  doc.setCreator('rrstudio Tools');
  return { doc, font, bold };
}

function signatures(labels: readonly string[], font: PDFFont): Block {
  const safe = safeText(font);
  const w = 210;
  return {
    h: 40,
    gap: 36,
    draw: (page, top) => {
      labels.forEach((label, i) => {
        const x = labels.length === 1 || i === 1 ? A4.w - MARGIN - w : MARGIN;
        page.drawLine({ start: { x, y: top - 22 }, end: { x: x + w, y: top - 22 }, thickness: 0.6, color: INK });
        page.drawText(safe(label), { x, y: top - 34, size: 9, font, color: MUTED });
      });
    },
  };
}

export async function buildReceiptPdf(
  input: ReceiptInput, cents: number, currency: Currency, lang: Lang, labels: ReceiptLabels,
): Promise<Uint8Array> {
  const { doc, font, bold } = await setup(`${labels.title} ${input.number}`.trim());
  const at = { x: MARGIN, width: WIDTH } as const;
  const field = (label: string, value: string, strong = false): Block[] =>
    value.trim() === ''
      ? []
      : [
          ...paragraph(label, { font, size: 9, color: MUTED }, { ...at, gap: 14, keep: true }),
          ...paragraph(value.trim(), { font: strong ? bold : font, size: strong ? 18 : 12 }, { ...at, gap: 2 }),
        ];
  const meta = [
    input.number.trim() && `${labels.number} ${input.number.trim()}`,
    [input.place.trim(), formatDate(input.date)].filter(Boolean).join(', '),
  ].filter((m) => m !== '');
  const blocks: Block[] = [
    ...paragraph(labels.title.toUpperCase(), { font: bold, size: 24 }, at),
    ...meta.flatMap((m) => paragraph(m, { font, size: 11 }, { ...at, align: 'right' })),
    ...field(labels.from, input.payer),
    ...field(labels.to, input.payee),
    ...field(labels.sum, formatMoney(cents, currency, lang), true),
    ...field(labels.words, amountInWords(cents, currency, lang)),
    ...field(labels.reason, input.reason),
    ...field(labels.payment, labels.method),
    signatures([labels.signature], font),
    ...paragraph(labels.disclaimer, { font, size: 8.5, color: MUTED }, { ...at, gap: 30 }),
  ];
  const pages = renderBlocks(doc, blocks, MARGIN);
  pageNumbers(pages, input.number.trim(), font, MARGIN);
  return doc.save();
}

/** Colonne della tabella: data, categoria, descrizione, km, importo. */
const COL = { date: MARGIN, category: MARGIN + 66, desc: MARGIN + 160, km: A4.w - MARGIN - 80, amount: A4.w - MARGIN };
const DESC_WIDTH = COL.km - COL.desc - 50;

export async function buildExpensePdf(
  input: ExpenseInput, report: ExpenseReport, currency: Currency, lang: Lang, labels: ExpenseLabels,
): Promise<Uint8Array> {
  const { doc, font, bold } = await setup(`${labels.title} ${input.number}`.trim());
  const safe = safeText(font);
  const money = (c: number) => safe(formatMoney(c, currency, lang));
  const at = { x: MARGIN, width: WIDTH } as const;
  const right = (page: PDFPage, s: string, x: number, y: number, f: PDFFont, size: number) =>
    page.drawText(s, { x: x - f.widthOfTextAtSize(s, size), y, size, font: f, color: INK });
  const rule = (page: PDFPage, y: number) => page.drawLine({ start: { x: MARGIN, y }, end: { x: A4.w - MARGIN, y }, thickness: 0.6, color: RULE });

  const info = [
    input.number.trim() && `${labels.number} ${input.number.trim()}`,
    input.date && `${labels.date}: ${formatDate(input.date)}`,
    input.person.trim() && `${labels.person}: ${input.person.trim()}`,
  ].filter(Boolean) as string[];
  const blocks: Block[] = [
    ...paragraph(labels.title.toUpperCase(), { font: bold, size: 20 }, at),
    ...paragraph(input.title.trim(), { font, size: 12 }, { ...at, gap: 2 }),
    ...info.flatMap((line, i) => paragraph(line, { font, size: 10 }, { ...at, gap: i === 0 ? 10 : 0 })),
  ];

  const tableHead = {
    h: 22,
    draw: (page: PDFPage, top: number) => {
      const [date, category, desc, km, amount] = labels.header.map((h) => safeText(bold)(h));
      const y = top - 12;
      page.drawText(date, { x: COL.date, y, size: 9, font: bold, color: MUTED });
      page.drawText(category, { x: COL.category, y, size: 9, font: bold, color: MUTED });
      page.drawText(desc, { x: COL.desc, y, size: 9, font: bold, color: MUTED });
      right(page, km, COL.km, y, bold, 9);
      right(page, amount, COL.amount, y, bold, 9);
      rule(page, top - 18);
    },
  };
  blocks.push({ ...tableHead, gap: 16, keep: true });
  const measure = (s: string) => font.widthOfTextAtSize(s, 9.5);
  for (const line of report.lines) {
    const desc = wrapText(safe(line.desc), DESC_WIDTH, measure);
    const category = wrapText(safe(labels.categories[line.category]), COL.desc - COL.category - 6, measure);
    const h = Math.max(desc.length, category.length) * 12 + 6;
    blocks.push({
      h,
      head: tableHead,
      draw: (page, top) => {
        const y = top - 11;
        page.drawText(safe(formatDate(line.date)), { x: COL.date, y, size: 9.5, font, color: INK });
        category.forEach((s, i) => page.drawText(s, { x: COL.category, y: y - i * 12, size: 9.5, font, color: INK }));
        desc.forEach((s, i) => page.drawText(s, { x: COL.desc, y: y - i * 12, size: 9.5, font, color: INK }));
        if (line.kmHundredths !== null) right(page, formatKm(line.kmHundredths, lang), COL.km, y, font, 9.5);
        right(page, money(line.cents), COL.amount, y, font, 9.5);
        rule(page, top - h);
      },
    });
  }

  // totali: restano insieme
  const totals: [string, number, boolean][] = [[labels.total, report.totalCents, report.advanceCents === 0]];
  if (report.advanceCents) {
    totals.push([labels.advance, report.advanceCents, false]);
    totals.push([report.balanceCents < 0 ? labels.giveBack : labels.refund, Math.abs(report.balanceCents), true]);
  }
  totals.forEach(([label, cents, strong], i) => {
    const f = strong ? bold : font;
    blocks.push({
      h: 17,
      gap: i === 0 ? 8 : 0,
      keep: i < totals.length - 1,
      draw: (page, top) => {
        right(page, safeText(f)(label), COL.km, top - 12, f, 11);
        right(page, money(cents), COL.amount, top - 12, f, 11);
      },
    });
  });
  if (report.kmHundredths > 0 && report.rateE4 !== null) {
    const text = labels.mileage.replace('{km}', formatKm(report.kmHundredths, lang)).replace('{rate}', `${formatRate(report.rateE4, lang)} ${currency}`);
    blocks.push(...paragraph(text, { font, size: 9, color: MUTED }, { ...at, gap: 10 }));
  }
  blocks.push(signatures([labels.signature, labels.approval], font));
  blocks.push(...paragraph(labels.disclaimer, { font, size: 8.5, color: MUTED }, { ...at, gap: 24 }));
  const pages = renderBlocks(doc, blocks, MARGIN);
  pageNumbers(pages, input.number.trim(), font, MARGIN);
  return doc.save();
}
