// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { toPdfText, wrapText } from '../invoice-generator/invoice-generator-pdf';
import { columnOrder, entries, entryDate, type Day, type Format, type Month, type Orientation, type Scope, type WeekStart } from './printable-calendar';

export interface CalendarLabels {
  title: string;
  /** Dodici nomi di mese. */
  months: string[];
  /** Sette abbreviazioni da lunedì. */
  weekdays: string[];
  /** Sette iniziali da lunedì (vista annuale). */
  initials: string[];
  week: string;
  list: string;
}

export interface CalendarPdfModel {
  months: Month[];
  scope: Scope;
  weekStart: WeekStart;
  weekNumbers: boolean;
  format: Format;
  orientation: Orientation;
  labels: CalendarLabels;
}

const PT = 72 / 25.4;
const SIZES: Record<Format, readonly [number, number]> = { a4: [210, 297], a3: [297, 420] };
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.4, 0.4, 0.4);
const LINE = rgb(0.6, 0.6, 0.6);
const RED = rgb(0.72, 0.1, 0.1);
const MARGIN = 10 * PT;

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
  clean(s: string): string;
}

/** Scrive con la coordinata y misurata dall'alto della pagina (linea di base). */
function write(page: PDFPage, text: string, x: number, top: number, size: number, font: PDFFont, color: RGB = INK): void {
  page.drawText(text, { x, y: page.getHeight() - top, size, font, color });
}

function rule(page: PDFPage, x1: number, top1: number, x2: number, top2: number, thickness = 0.6): void {
  const h = page.getHeight();
  page.drawLine({ start: { x: x1, y: h - top1 }, end: { x: x2, y: h - top2 }, thickness, color: LINE });
}

const dayColor = (d: Day): RGB => (d.holiday || d.weekday === 0 ? RED : INK);

/** Pagina di un mese. Torna false se qualche testo non è entrato nella sua casella. */
function drawMonth(page: PDFPage, m: Month, model: CalendarPdfModel, fonts: Fonts): boolean {
  const { labels } = model;
  const k = model.format === 'a3' ? Math.SQRT2 : 1;
  const width = page.getWidth() - 2 * MARGIN;
  write(page, fonts.clean(`${labels.months[m.month - 1]} ${m.year}`), MARGIN, MARGIN + 18 * k, 22 * k, fonts.bold);
  const headTop = MARGIN + 28 * k;
  const gridTop = headTop + 16 * k;
  const bottom = page.getHeight() - MARGIN;
  const weekWidth = model.weekNumbers ? 22 * k : 0;
  const cell = (width - weekWidth) / 7;
  const row = (bottom - gridTop) / m.weeks.length;
  const left = MARGIN + weekWidth;
  columnOrder(model.weekStart).forEach((wd, i) => write(page, fonts.clean(labels.weekdays[wd]), left + i * cell + 3 * k, headTop + 11 * k, 10 * k, fonts.bold, MUTED));
  if (model.weekNumbers) write(page, fonts.clean(labels.week), MARGIN, headTop + 11 * k, 8 * k, fonts.regular, MUTED);

  for (let i = 0; i <= m.weeks.length; i++) rule(page, MARGIN, gridTop + i * row, MARGIN + width, gridTop + i * row);
  for (let i = 0; i <= 7; i++) rule(page, left + i * cell, gridTop, left + i * cell, bottom);
  if (model.weekNumbers) rule(page, MARGIN, gridTop, MARGIN, bottom);

  let complete = true;
  const size = 8 * k;
  const step = size * 1.2;
  m.weeks.forEach((week, r) => {
    const top = gridTop + r * row;
    if (model.weekNumbers) write(page, String(week.number), MARGIN + 4 * k, top + 13 * k, 8 * k, fonts.regular, MUTED);
    week.days.forEach((day, c) => {
      if (!day) return;
      const x = left + c * cell + 3 * k;
      write(page, String(day.d), x, top + 13 * k, 12 * k, fonts.bold, dayColor(day));
      const measure = (font: PDFFont) => (s: string) => font.widthOfTextAtSize(s, size);
      const blocks = [
        ...(day.holiday ? [{ text: day.holiday, font: fonts.bold, color: RED }] : []),
        ...day.events.map((text) => ({ text, font: fonts.regular, color: INK })),
      ];
      const lines = blocks.flatMap((b) => wrapText(fonts.clean(b.text), cell - 6 * k, measure(b.font)).map((text) => ({ ...b, text })));
      const room = Math.max(0, Math.floor((row - 18 * k) / step));
      // se non entra tutto, l'ultima riga dice quante righe mancano
      const shown = lines.length <= room ? lines.length : Math.max(0, room - 1);
      lines.slice(0, shown).forEach((l, i) => write(page, l.text, x, top + 24 * k + i * step, size, l.font, l.color));
      if (shown < lines.length) {
        complete = false;
        write(page, `+${lines.length - shown}…`, x, top + 24 * k + shown * step, size, fonts.bold, MUTED);
      }
    });
  });
  return complete;
}

function drawYear(page: PDFPage, months: Month[], model: CalendarPdfModel, fonts: Fonts): void {
  const { labels } = model;
  const columns = model.orientation === 'portrait' ? 3 : 4;
  const rows = 12 / columns;
  const titleSize = model.format === 'a3' ? 28 : 20;
  write(page, fonts.clean(`${labels.title} ${months[0].year}`), MARGIN, MARGIN + titleSize * 0.8, titleSize, fonts.bold);
  const top0 = MARGIN + titleSize * 1.5;
  const gap = 12;
  const boxW = (page.getWidth() - 2 * MARGIN - gap * (columns - 1)) / columns;
  const boxH = (page.getHeight() - MARGIN - top0 - gap * (rows - 1)) / rows;
  const slots = model.weekNumbers ? 8 : 7;
  const cellW = boxW / slots;
  // titolo del mese, intestazione dei giorni e sei settimane
  const cellH = boxH / 8.3;
  const size = Math.min(cellW * 0.52, cellH * 0.65);

  months.forEach((m, index) => {
    const x0 = MARGIN + (index % columns) * (boxW + gap);
    const top = top0 + Math.floor(index / columns) * (boxH + gap);
    write(page, fonts.clean(labels.months[m.month - 1]), x0, top + size * 1.3, size * 1.35, fonts.bold);
    const center = (text: string, slot: number, y: number, font: PDFFont, color: RGB) =>
      write(page, text, x0 + slot * cellW + (cellW - font.widthOfTextAtSize(text, size)) / 2, y, size, font, color);
    const offset = slots - 7;
    const headY = top + cellH * 2;
    columnOrder(model.weekStart).forEach((wd, i) => center(fonts.clean(labels.initials[wd]), i + offset, headY, fonts.bold, MUTED));
    rule(page, x0, headY + cellH * 0.25, x0 + boxW, headY + cellH * 0.25, 0.4);
    m.weeks.forEach((week, r) => {
      const y = headY + cellH * (r + 1.1);
      if (offset) center(String(week.number), 0, y, fonts.regular, MUTED);
      week.days.forEach((day, c) => {
        if (!day) return;
        const slot = c + offset;
        center(String(day.d), slot, y, day.holiday || day.events.length ? fonts.bold : fonts.regular, dayColor(day));
        const x = x0 + slot * cellW;
        // non solo colore: riquadro per le festività, sottolineatura per gli eventi
        if (day.holiday) {
          page.drawRectangle({ x: x + cellW * 0.08, y: page.getHeight() - y - size * 0.3, width: cellW * 0.84, height: size * 1.3, borderColor: RED, borderWidth: 0.6 });
        }
        if (day.events.length) rule(page, x + cellW * 0.2, y + size * 0.18, x + cellW * 0.8, y + size * 0.18, 0.8);
      });
    });
  });
}

/** Elenco di festività ed eventi su due colonne, con le pagine che servono. */
function drawList(doc: PDFDocument, model: CalendarPdfModel, size: [number, number], fonts: Fonts): void {
  const list = entries(model.months);
  if (!list.length) return;
  const fontSize = 9;
  const step = 12;
  const columnWidth = (size[0] - 3 * MARGIN) / 2;
  const top = MARGIN + 34;
  let page: PDFPage | null = null;
  let column = 0;
  let y = 0;
  for (const e of list) {
    const lines = wrapText(fonts.clean(e.text), columnWidth - 34, (s) => fonts.regular.widthOfTextAtSize(s, fontSize));
    if (!page || y + lines.length * step > size[1] - MARGIN) {
      if (page && column === 0) column = 1;
      else {
        page = doc.addPage(size);
        column = 0;
        write(page, fonts.clean(`${model.labels.list} ${model.months[0].year}`), MARGIN, MARGIN + 14, 16, fonts.bold);
      }
      y = top;
    }
    const x = MARGIN + column * (columnWidth + MARGIN);
    write(page, entryDate(e), x, y, fontSize, fonts.bold, e.holiday ? RED : INK);
    lines.forEach((l, i) => write(page!, l, x + 34, y + i * step, fontSize, fonts.regular));
    y += lines.length * step;
  }
}

export async function buildCalendarPdf(model: CalendarPdfModel): Promise<Uint8Array> {
  if (!model.months.length) throw new Error('empty calendar');
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(regular.getCharacterSet());
  const fonts: Fonts = { regular, bold, clean: (s) => toPdfText(s, allowed) };
  doc.setTitle(`${model.labels.title} ${model.months[0].year}`);
  const [short, long] = SIZES[model.format];
  const size: [number, number] = model.orientation === 'portrait' ? [short * PT, long * PT] : [long * PT, short * PT];
  if (model.scope === 'year') {
    drawYear(doc.addPage(size), model.months, model, fonts);
    drawList(doc, model, size, fonts);
  } else {
    let complete = true;
    for (const m of model.months) complete = drawMonth(doc.addPage(size), m, model, fonts) && complete;
    // qualche casella era troppo piena: l'elenco intero va in coda
    if (!complete) drawList(doc, model, size, fonts);
  }
  return doc.save();
}
