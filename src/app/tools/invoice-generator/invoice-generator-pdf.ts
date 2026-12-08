// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  formatDate, formatIban, formatMoney, formatPercent, formatQuantity,
  type CalcLine, type Currency, type DocType, type InvoiceInput, type Lang, type Totals,
} from './invoice-generator';

/** Testi del PDF già tradotti (li fornisce la pagina dal dizionario). `pageOf` contiene {n} e {total}. */
export interface PdfLabels {
  title: Record<DocType, string>;
  number: string;
  date: string;
  due: Record<DocType, string>;
  from: string;
  to: string;
  vatId: string;
  taxCode: string;
  desc: string;
  qty: string;
  price: string;
  vat: string;
  amount: string;
  subtotal: string;
  discount: string;
  taxable: string;
  vatOn: string;
  stamp: string;
  total: string;
  withholding: string;
  payable: string;
  notes: string;
  iban: string;
  pageOf: string;
}

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 42;
const BOTTOM = 56;
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.4, 0.4, 0.4);
const LINE = rgb(0.75, 0.75, 0.75);

/**
 * Rende il testo scrivibile con un font standard (WinAnsi): toglie i caratteri di controllo, prova a ridurre le
 * lettere accentate non supportate alla lettera base e sostituisce il resto con «?». Le a capo restano.
 */
export function toPdfText(text: string, allowed: ReadonlySet<number>): string {
  let out = '';
  for (const ch of text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ')) {
    const cp = ch.codePointAt(0) ?? 0;
    if (ch === '\n' || (allowed.has(cp) && cp >= 32)) {
      out += ch;
      continue;
    }
    if (cp < 32 || cp === 0x7f) continue;
    if (cp === 0x202f || cp === 0x2009 || cp === 0x2007) {
      out += ' ';
      continue;
    }
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    out += base !== ch && [...base].every((c) => allowed.has(c.codePointAt(0) ?? 0)) ? base : '?';
  }
  return out;
}

/** Spezza il testo in righe che stanno in `maxWidth` (misurate da `measure`); le parole troppo lunghe vanno a capo a metà. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const word of para.split(/ +/).filter(Boolean)) {
      const attempt = cur === '' ? word : `${cur} ${word}`;
      if (measure(attempt) <= maxWidth) {
        cur = attempt;
        continue;
      }
      if (cur !== '') out.push(cur);
      cur = '';
      let rest = word;
      while (measure(rest) > maxWidth && rest.length > 1) {
        let n = rest.length - 1;
        while (n > 1 && measure(rest.slice(0, n)) > maxWidth) n--;
        out.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      cur = rest;
    }
    out.push(cur);
  }
  return out;
}

export interface PdfModel {
  input: InvoiceInput;
  lines: CalcLine[];
  totals: Totals;
  lang: Lang;
  labels: PdfLabels;
}

/** Genera il PDF A4: intestazione, parti, tabella righe (con ripetizione dell'intestazione a pagina nuova), totali, note. */
export async function buildInvoicePdf(model: PdfModel): Promise<Uint8Array> {
  const { input, lines, totals, lang, labels } = model;
  const cur: Currency = input.currency;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(font.getCharacterSet());
  const t = (s: string) => toPdfText(s, allowed);
  const money = (c: number) => t(formatMoney(c, cur, lang));
  const width = (f: PDFFont, size: number) => (s: string) => f.widthOfTextAtSize(s, size);

  doc.setTitle(t(`${labels.title[input.type]} ${input.number}`.trim()));
  doc.setProducer('rrstudio Tools');
  doc.setCreator('rrstudio Tools');

  let page: PDFPage = doc.addPage([A4.w, A4.h]);
  let y = A4.h - MARGIN;
  const right = A4.w - MARGIN;
  const textRight = (p: PDFPage, s: string, x: number, yy: number, f: PDFFont, size: number) =>
    p.drawText(s, { x: x - f.widthOfTextAtSize(s, size), y: yy, size, font: f, color: INK });

  const newPage = () => {
    page = doc.addPage([A4.w, A4.h]);
    y = A4.h - MARGIN;
  };
  const ensure = (h: number) => {
    if (y - h < BOTTOM) {
      newPage();
      return true;
    }
    return false;
  };
  const rule = (yy: number) => page.drawLine({ start: { x: MARGIN, y: yy }, end: { x: right, y: yy }, thickness: 0.6, color: LINE });

  // --- intestazione ---
  page.drawText(t(labels.title[input.type]).toUpperCase(), { x: MARGIN, y: y - 18, size: 22, font: bold, color: INK });
  const meta: string[] = [];
  if (input.number.trim()) meta.push(`${labels.number} ${input.number.trim()}`);
  if (input.date.trim()) meta.push(`${labels.date}: ${formatDate(input.date)}`);
  if (input.type !== 'receipt' && input.due.trim()) meta.push(`${labels.due[input.type]}: ${formatDate(input.due)}`);
  let my = y - 10;
  for (const m of meta) {
    textRight(page, t(m), right, my, font, 10);
    my -= 14;
  }
  y = Math.min(y - 36, my - 4);

  // --- emittente e cliente ---
  const colW = (right - MARGIN - 24) / 2;
  const partyLines = (title: string, p: InvoiceInput['issuer']): { text: string; bold: boolean }[] => {
    const out: { text: string; bold: boolean }[] = [{ text: title.toUpperCase(), bold: false }];
    const f9 = width(font, 10);
    const f10b = width(bold, 11);
    if (p.name.trim()) for (const l of wrapText(t(p.name.trim()), colW, f10b)) out.push({ text: l, bold: true });
    if (p.address.trim()) for (const l of wrapText(t(p.address.trim()), colW, f9)) out.push({ text: l, bold: false });
    if (p.vat.trim()) out.push({ text: t(`${labels.vatId}: ${p.vat.trim()}`), bold: false });
    if (p.taxCode.trim()) out.push({ text: t(`${labels.taxCode}: ${p.taxCode.trim()}`), bold: false });
    return out;
  };
  const blocks = [partyLines(labels.from, input.issuer), partyLines(labels.to, input.customer)];
  const rows = Math.max(blocks[0].length, blocks[1].length);
  // il blocco delle parti sta in una pagina intera al massimo: indirizzi lunghi sono comunque limitati a poche righe
  for (let r = 0; r < rows; r++) {
    ensure(14);
    blocks.forEach((b, c) => {
      const row = b[r];
      if (!row) return;
      const header = r === 0;
      page.drawText(row.text, {
        x: MARGIN + c * (colW + 24), y: y - 10, size: header ? 8 : row.bold ? 11 : 10,
        font: row.bold ? bold : font, color: header ? MUTED : INK,
      });
    });
    y -= r === 0 ? 14 : 13;
  }
  y -= 14;

  // --- tabella righe ---
  const xQty = 330;
  const xPrice = 410;
  const xVat = 455;
  const descW = xQty - 60 - MARGIN - 6;
  const header = () => {
    page.drawText(t(labels.desc), { x: MARGIN, y: y - 10, size: 8.5, font: bold, color: MUTED });
    textRight(page, t(labels.qty), xQty, y - 10, bold, 8.5);
    textRight(page, t(labels.price), xPrice, y - 10, bold, 8.5);
    textRight(page, t(labels.vat), xVat, y - 10, bold, 8.5);
    textRight(page, t(labels.amount), right, y - 10, bold, 8.5);
    y -= 16;
    rule(y);
    y -= 4;
  };
  ensure(60);
  header();
  const mDesc = width(font, 10);
  lines.forEach((l, i) => {
    const wrapped = wrapText(t(l.desc), descW, mDesc);
    const h = wrapped.length * 12.5 + 8;
    if (ensure(h + 20)) header();
    wrapped.forEach((w, k) => page.drawText(w, { x: MARGIN, y: y - 11 - k * 12.5, size: 10, font, color: INK }));
    const ty = y - 11;
    textRight(page, t(formatQuantity(l.qtyMilli, lang)), xQty, ty, font, 10);
    textRight(page, money(l.priceCents), xPrice + 36, ty, font, 10);
    textRight(page, t(formatPercent(l.vatBp, lang)), xVat + 10, ty, font, 10);
    textRight(page, money(totals.lineNets[i]), right, ty, font, 10);
    y -= h;
    rule(y);
  });
  y -= 12;

  // --- totali (restano insieme) ---
  const tot: { label: string; value: string; strong?: boolean }[] = [{ label: labels.subtotal, value: money(totals.subtotalCents) }];
  if (totals.discountCents > 0) {
    tot.push({ label: labels.discount, value: `-${money(totals.discountCents)}` });
    tot.push({ label: labels.taxable, value: money(totals.taxableCents) });
  }
  for (const g of totals.vatGroups) {
    tot.push({ label: labels.vatOn.replace('{rate}', formatPercent(g.rateBp, lang)).replace('{base}', formatMoney(g.taxableCents, cur, lang)), value: money(g.vatCents) });
  }
  if (totals.stampCents > 0) tot.push({ label: labels.stamp, value: money(totals.stampCents) });
  tot.push({ label: labels.total, value: money(totals.totalCents), strong: true });
  if (input.withholding) {
    tot.push({ label: labels.withholding, value: `-${money(totals.withholdingCents)}` });
    tot.push({ label: labels.payable, value: money(totals.payableCents), strong: true });
  }
  ensure(tot.length * 16 + 10);
  const xl = 300;
  for (const row of tot) {
    const f = row.strong ? bold : font;
    const size = row.strong ? 11 : 10;
    const label = t(row.label);
    const maxLabel = right - xl - 90;
    // un'etichetta troppo lunga (IVA con base) si tronca con tre puntini
    let shown = label;
    while (shown.length > 1 && f.widthOfTextAtSize(shown, size) > maxLabel) shown = shown.slice(0, -1);
    if (shown !== label) shown = `${shown.trimEnd()}...`;
    if (row.strong) {
      y -= 4;
      rule(y);
    }
    page.drawText(shown, { x: xl, y: y - 11, size, font: f, color: row.strong ? INK : MUTED });
    textRight(page, t(row.value), right, y - 11, f, size);
    y -= 16;
  }
  y -= 12;

  // --- note e IBAN ---
  const mNote = width(font, 9.5);
  const block = (title: string, body: string) => {
    const wrapped = wrapText(t(body), right - MARGIN, mNote);
    ensure(26);
    page.drawText(t(title).toUpperCase(), { x: MARGIN, y: y - 9, size: 8, font: bold, color: MUTED });
    y -= 14;
    for (const w of wrapped) {
      ensure(14);
      page.drawText(w, { x: MARGIN, y: y - 10, size: 9.5, font, color: INK });
      y -= 12.5;
    }
    y -= 8;
  };
  if (input.iban.trim()) block(labels.iban, formatIban(input.iban));
  if (input.notes.trim()) block(labels.notes, input.notes.trim());

  // --- numero di pagina ---
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const s = t(labels.pageOf.replace('{n}', String(i + 1)).replace('{total}', String(pages.length)));
    const w = font.widthOfTextAtSize(s, 8);
    p.drawText(s, { x: (A4.w - w) / 2, y: 28, size: 8, font, color: MUTED });
  });
  return doc.save();
}
