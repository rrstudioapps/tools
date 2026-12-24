// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Etichette su fogli: modelli comuni, lettura dell'elenco o del CSV, impaginazione (misure in mm, corpo in punti).
 * L'impaginazione è la stessa per l'anteprima SVG e per il PDF.
 */
import { normalizeInput } from '../barcode-generator/barcode';
import { QrError, encodeQr } from '../qr-code/qr-encoder';
import { darkRuns } from '../qr-code/qr-render';

export const MM_PER_PT = 25.4 / 72;
export const MAX_LABELS = 2000;
export const MAX_INPUT = 500_000;
export const MAX_COPIES = 100;
export const MAX_GRID = 20;
export const MIN_FONT = 5;
export const MAX_FONT = 36;
export const MAX_OFFSET = 10;
/** Lunghezza massima del contenuto di un QR in un'etichetta. */
export const MAX_QR_TEXT = 500;
/** Oltre queste misure il testo di un'etichetta non si legge: si taglia prima di impaginare. */
export const MAX_LINES = 40;
export const MAX_LINE_LENGTH = 500;
/** Sotto queste larghezze del modulo (mm) la lettura diventa incerta. */
export const MIN_QR_MODULE = 0.33;
export const MIN_BAR_MODULE = 0.19;

export type PageId = 'a4' | 'letter';
export const PAGES: Record<PageId, { w: number; h: number }> = { a4: { w: 210, h: 297 }, letter: { w: 215.9, h: 279.4 } };

export interface Sheet {
  page: PageId;
  cols: number;
  rows: number;
  w: number;
  h: number;
  left: number;
  top: number;
  gapX: number;
  gapY: number;
}

export const TEMPLATE_IDS = ['a4-24', 'a4-21', 'a4-14', 'a4-8', 'custom'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export const TEMPLATES: Record<Exclude<TemplateId, 'custom'>, Sheet> = {
  'a4-24': { page: 'a4', cols: 3, rows: 8, w: 70, h: 37, left: 0, top: 0.5, gapX: 0, gapY: 0 },
  'a4-21': { page: 'a4', cols: 3, rows: 7, w: 63.5, h: 38.1, left: 7.2, top: 15.15, gapX: 2.5, gapY: 0 },
  'a4-14': { page: 'a4', cols: 2, rows: 7, w: 99.1, h: 38.1, left: 4.65, top: 15.15, gapX: 2.5, gapY: 0 },
  'a4-8': { page: 'a4', cols: 2, rows: 4, w: 99.1, h: 67.7, left: 4.65, top: 13.1, gapX: 2.5, gapY: 0 },
};

export type SheetError = 'grid' | 'size' | 'margin' | 'width' | 'height';

/** Controlla che la griglia abbia senso e stia nel foglio. */
export function validateSheet(s: Sheet): SheetError[] {
  const errors: SheetError[] = [];
  const whole = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_GRID;
  if (!whole(s.cols) || !whole(s.rows)) errors.push('grid');
  if (!(s.w >= 10) || !(s.h >= 8)) errors.push('size');
  if (![s.left, s.top, s.gapX, s.gapY].every((n) => n >= 0)) errors.push('margin');
  if (errors.length > 0) return errors;
  const page = PAGES[s.page];
  if (s.left + s.cols * s.w + (s.cols - 1) * s.gapX > page.w + 0.05) errors.push('width');
  if (s.top + s.rows * s.h + (s.rows - 1) * s.gapY > page.h + 0.05) errors.push('height');
  return errors;
}

export type ListMode = 'lines' | 'blocks' | 'csv';

export interface Label {
  lines: string[];
  /** Testo da mettere nel QR o nel codice a barre. */
  code: string;
}

/** Elenco → etichette. «lines»: una per riga, con | per andare a capo. «blocks»: separate da una riga vuota. */
export function parseList(text: string, mode: 'lines' | 'blocks'): Label[] {
  const normalized = text.replace(/\r\n?/g, '\n');
  const chunks = mode === 'lines' ? normalized.split('\n') : normalized.split(/\n(?:[ \t]*\n)+/);
  const out: Label[] = [];
  for (const chunk of chunks) {
    const lines = chunk.split(mode === 'lines' ? '|' : '\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length > 0) out.push({ lines, code: lines[0] });
  }
  return out;
}

/** Nomi di colonna dalla prima riga del CSV: mai vuoti né ripetuti. */
export function headerNames(row: readonly string[], fallback: string): string[] {
  const used = new Set<string>();
  return row.map((cell, i) => {
    const base = cell.trim() || `${fallback} ${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`;
    used.add(name.toLowerCase());
    return name;
  });
}

/**
 * Righe del CSV → etichette. Nel modello ogni {{colonna}} è sostituita dal valore (le colonne sconosciute restano
 * visibili); le righe rimaste vuote si saltano. Senza modello, una riga per colonna.
 */
export function labelsFromRows(headers: readonly string[], rows: readonly (readonly string[])[], template: string, codeColumn: string): Label[] {
  const index = new Map(headers.map((h, i) => [h.toLowerCase(), i]));
  const codeIndex = index.get(codeColumn.toLowerCase());
  const model = template.trim() === '' ? headers.map((h) => `{{${h}}}`).join('\n') : template;
  const out: Label[] = [];
  for (const row of rows) {
    const lines: string[] = [];
    for (const source of model.split(/\r\n?|\n/)) {
      const line = source
        .replace(/\{\{([^{}]*)\}\}/g, (tag, name: string) => {
          const i = index.get(name.trim().toLowerCase());
          return i === undefined ? tag : (row[i] ?? '');
        })
        .replace(/\s+/g, ' ')
        .trim();
      if (line) lines.push(line);
    }
    const code = codeIndex === undefined ? '' : (row[codeIndex] ?? '').trim();
    if (lines.length > 0 || code) out.push({ lines, code });
  }
  return out;
}

export interface Placement {
  sheet: number;
  col: number;
  row: number;
  label: Label;
}

/** Dispone le etichette (con le copie) sui fogli, saltando le posizioni già usate del primo. */
export function placeLabels(labels: readonly Label[], sheet: Sheet, skip: number, copies: number): { placed: Placement[]; sheets: number; tooMany: boolean } {
  const perSheet = sheet.cols * sheet.rows;
  const start = Math.min(Math.max(0, Math.trunc(skip) || 0), perSheet - 1);
  const times = Math.min(MAX_COPIES, Math.max(1, Math.trunc(copies) || 1));
  const tooMany = labels.length * times > MAX_LABELS;
  const placed: Placement[] = [];
  for (const label of labels) {
    for (let c = 0; c < times && placed.length < MAX_LABELS; c++) {
      const pos = start + placed.length;
      const inSheet = pos % perSheet;
      placed.push({ sheet: Math.floor(pos / perSheet), col: inSheet % sheet.cols, row: Math.floor(inSheet / sheet.cols), label });
    }
    if (placed.length >= MAX_LABELS) break;
  }
  return { placed, sheets: placed.length ? placed[placed.length - 1].sheet + 1 : 0, tooMany };
}

/** Angolo in alto a sinistra dell'etichetta, in mm dall'angolo in alto a sinistra del foglio. */
export function labelOrigin(sheet: Sheet, col: number, row: number, offsetX = 0, offsetY = 0): { x: number; y: number } {
  return { x: sheet.left + col * (sheet.w + sheet.gapX) + offsetX, y: sheet.top + row * (sheet.h + sheet.gapY) + offsetY };
}

export type CodeType = 'none' | 'qr' | 'code128' | 'ean13';
export type Align = 'left' | 'center';

export interface Style {
  fontSize: number;
  align: Align;
  boldFirst: boolean;
  padding: number;
  code: CodeType;
}

/** Misure del carattere: larghezza in punti e pulizia dei caratteri che il font non sa scrivere. */
export interface Metrics {
  width(text: string, size: number, bold: boolean): number;
  clean(text: string): string;
}

/** Stima usata finché i font veri non sono caricati. */
export const APPROX_METRICS: Metrics = { width: (text, size, bold) => text.length * size * (bold ? 0.56 : 0.52), clean: (t) => t };

/** Moduli di un codice a barre come stringa di 0 e 1 (la fornisce jsbarcode). */
export type Bars = (value: string, format: 'CODE128' | 'EAN13') => string;

export interface TextLine {
  text: string;
  /** mm dall'angolo dell'etichetta; y è la linea di base. */
  x: number;
  y: number;
  width: number;
  size: number;
  bold: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  lines: TextLine[];
  rects: Rect[];
  /** Testo tagliato perché non ci stava neanche al corpo minimo. */
  cut: boolean;
  /** Codice richiesto ma non generabile (contenuto vuoto, non valido o troppo lungo). */
  badCode: boolean;
  /** Codice generato ma con moduli molto piccoli. */
  smallCode: boolean;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LINE_HEIGHT = 1.2;

function wrap(text: string, max: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const attempt = cur ? `${cur} ${word}` : word;
    if (measure(attempt) <= max) {
      cur = attempt;
      continue;
    }
    if (cur) out.push(cur);
    let rest = word;
    while (rest.length > 1 && measure(rest) > max) {
      let n = rest.length - 1;
      while (n > 1 && measure(rest.slice(0, n)) > max) n--;
      out.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    cur = rest;
  }
  if (cur) out.push(cur);
  return out;
}

/** Testo nel riquadro: il corpo si riduce a mezzi punti finché tutto ci sta, poi si taglia. */
function fitText(source: readonly string[], box: Box, style: Style, metrics: Metrics): { lines: TextLine[]; cut: boolean } {
  const texts = source.slice(0, MAX_LINES).map((t) => metrics.clean(t.slice(0, MAX_LINE_LENGTH)));
  const clipped = source.length > MAX_LINES || source.some((t) => t.length > MAX_LINE_LENGTH);
  if (texts.length === 0) return { lines: [], cut: false };
  const widthPt = box.w / MM_PER_PT;
  const heightPt = box.h / MM_PER_PT;
  let size = Math.min(MAX_FONT, Math.max(MIN_FONT, style.fontSize));
  for (;;) {
    const rows = texts.flatMap((t, i) => {
      const bold = style.boldFirst && i === 0;
      return wrap(t, widthPt, (s) => metrics.width(s, size, bold)).map((text) => ({ text, bold }));
    });
    const fits = rows.length * size * LINE_HEIGHT <= heightPt;
    if (!fits && size > MIN_FONT) {
      size = Math.max(MIN_FONT, size - 0.5);
      continue;
    }
    const shown = fits ? rows : rows.slice(0, Math.floor(heightPt / (size * LINE_HEIGHT)));
    const lineMm = size * LINE_HEIGHT * MM_PER_PT;
    const top = box.y + (box.h - shown.length * lineMm) / 2;
    const lines = shown.map((r, i) => {
      const width = metrics.width(r.text, size, r.bold) * MM_PER_PT;
      const x = style.align === 'center' ? box.x + (box.w - width) / 2 : box.x;
      return { text: r.text, x, y: top + i * lineMm + size * 0.93 * MM_PER_PT, width, size, bold: r.bold };
    });
    return { lines, cut: !fits || clipped };
  }
}

/** Lo stesso QR serve ad anteprima, avvisi e PDF, e si ricalcola a ogni tasto: si tiene in memoria. */
const qrCache = new Map<string, { size: number; runs: ReturnType<typeof darkRuns> }>();

function qrMatrix(value: string): { size: number; runs: ReturnType<typeof darkRuns> } {
  let found = qrCache.get(value);
  if (!found) {
    const qr = encodeQr(value, { ecl: 'M' });
    found = { size: qr.size, runs: darkRuns(qr) };
    if (qrCache.size >= MAX_LABELS) qrCache.clear();
    qrCache.set(value, found);
  }
  return found;
}

function qrRects(value: string, x: number, y: number, side: number): { rects: Rect[]; module: number } | null {
  if (!value || value.length > MAX_QR_TEXT) return null;
  try {
    const { size, runs } = qrMatrix(value);
    const module = side / size;
    return { module, rects: runs.map((r) => ({ x: x + r.x * module, y: y + r.y * module, w: r.w * module, h: module })) };
  } catch (e) {
    if (e instanceof QrError) return null;
    throw e;
  }
}

/** Impagina il contenuto di un'etichetta (coordinate in mm dal suo angolo in alto a sinistra). */
export function layoutLabel(label: Label, size: { w: number; h: number }, style: Style, metrics: Metrics, bars: Bars | null): Layout {
  const pad = Math.min(Math.max(0, style.padding), Math.min(size.w, size.h) / 4);
  const box: Box = { x: pad, y: pad, w: size.w - 2 * pad, h: size.h - 2 * pad };
  const out: Layout = { lines: [], rects: [], cut: false, badCode: false, smallCode: false };
  let text = box;

  if (style.code === 'qr') {
    const side = Math.min(box.h, label.lines.length ? box.w * 0.45 : box.w);
    const x = label.lines.length ? box.x : box.x + (box.w - side) / 2;
    const qr = qrRects(label.code, x, box.y + (box.h - side) / 2, side);
    if (qr) {
      out.rects = qr.rects;
      out.smallCode = qr.module < MIN_QR_MODULE;
      text = { x: box.x + side + 2, y: box.y, w: Math.max(1, box.w - side - 2), h: box.h };
    } else out.badCode = true;
  } else if (style.code !== 'none' && bars) {
    const format = style.code === 'ean13' ? 'EAN13' : 'CODE128';
    const n = normalizeInput(format, label.code);
    const digits = 7;
    const digitsMm = digits * LINE_HEIGHT * MM_PER_PT;
    // serve posto per almeno 3 mm di barre più le cifre
    if (!n.ok || box.h < digitsMm + 3) out.badCode = true;
    else {
      const modules = bars(n.value, format);
      // zona chiara di 10 moduli per lato
      const module = Math.min(0.5, box.w / (modules.length + 20));
      const height = label.lines.length ? Math.min(box.h * 0.5, 18) : Math.min(box.h, 25);
      const barH = Math.max(3, height - digitsMm);
      const top = box.y + box.h - barH - digitsMm;
      const x0 = box.x + (box.w - modules.length * module) / 2;
      for (const run of modules.matchAll(/1+/g)) out.rects.push({ x: x0 + run.index * module, y: top, w: run[0].length * module, h: barH });
      const value = metrics.clean(n.value);
      // cifre più piccole se sono più larghe dell'etichetta
      const natural = metrics.width(value, digits, false) * MM_PER_PT;
      const size = natural > box.w ? (digits * box.w) / natural : digits;
      const width = Math.min(box.w, natural);
      out.lines.push({ text: value, x: box.x + (box.w - width) / 2, y: top + barH + digits * MM_PER_PT, width, size, bold: false });
      out.smallCode = module < MIN_BAR_MODULE;
      text = { x: box.x, y: box.y, w: box.w, h: Math.max(0, top - box.y - 1) };
    }
  }

  const fitted = fitText(label.lines, text, style, metrics);
  out.lines.push(...fitted.lines);
  out.cut = fitted.cut;
  return out;
}
