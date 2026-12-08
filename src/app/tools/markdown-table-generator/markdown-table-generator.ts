// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Tabelle Markdown: modello a griglia, importazione (CSV/TSV, tabella HTML, tabella Markdown) ed esportazione
 * (Markdown con colonne allineate, CSV, TSV). Logica pura: il rendering Markdown resta in `markdown-editor`.
 */

export type Align = 'left' | 'center' | 'right';

export interface MdTable {
  header: string[];
  rows: string[][];
  aligns: Align[];
}

export const MAX_ROWS = 300;
export const MAX_COLS = 20;
export const MAX_INPUT_CHARS = 1_000_000;

export type ImportFormat = 'markdown' | 'html' | 'csv' | 'tsv';
export type ImportError = 'empty' | 'toolarge' | 'notable';
export type ImportResult = { ok: true; table: MdTable; format: ImportFormat; truncated: boolean } | { ok: false; error: ImportError };

// --- larghezza in caratteri ---

/** Intervalli (inclusivi) di code point a larghezza doppia: CJK, Hangul, forme a larghezza piena, emoji. */
const WIDE: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f], [0x231a, 0x231b], [0x2329, 0x232a], [0x23e9, 0x23ec], [0x23f0, 0x23f0], [0x23f3, 0x23f3], [0x25fd, 0x25fe],
  [0x2614, 0x2615], [0x2648, 0x2653], [0x267f, 0x267f], [0x2693, 0x2693], [0x26a1, 0x26a1], [0x26aa, 0x26ab], [0x26bd, 0x26be],
  [0x26c4, 0x26c5], [0x26ce, 0x26ce], [0x26d4, 0x26d4], [0x26ea, 0x26ea], [0x26f2, 0x26f3], [0x26f5, 0x26f5], [0x26fa, 0x26fa],
  [0x26fd, 0x26fd], [0x2705, 0x2705], [0x270a, 0x270b], [0x2728, 0x2728], [0x274c, 0x274c], [0x274e, 0x274e], [0x2753, 0x2755],
  [0x2757, 0x2757], [0x2795, 0x2797], [0x27b0, 0x27b0], [0x27bf, 0x27bf], [0x2b1b, 0x2b1c], [0x2b50, 0x2b50], [0x2b55, 0x2b55],
  [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0xa4cf], [0xa960, 0xa97f], [0xac00, 0xd7a3], [0xf900, 0xfaff],
  [0xfe10, 0xfe19], [0xfe30, 0xfe6f], [0xff01, 0xff60], [0xffe0, 0xffe6], [0x1f004, 0x1f004], [0x1f0cf, 0x1f0cf], [0x1f18e, 0x1f18e],
  [0x1f191, 0x1f19a], [0x1f1e6, 0x1f1ff], [0x1f200, 0x1f320], [0x1f32d, 0x1f335], [0x1f337, 0x1f37c], [0x1f37e, 0x1f393],
  [0x1f3a0, 0x1f3ca], [0x1f3cf, 0x1f3d3], [0x1f3e0, 0x1f3f0], [0x1f3f4, 0x1f3f4], [0x1f3f8, 0x1f43e], [0x1f440, 0x1f440],
  [0x1f442, 0x1f4fc], [0x1f4ff, 0x1f53d], [0x1f54b, 0x1f54e], [0x1f550, 0x1f567], [0x1f57a, 0x1f57a], [0x1f595, 0x1f596],
  [0x1f5a4, 0x1f5a4], [0x1f5fb, 0x1f64f], [0x1f680, 0x1f6c5], [0x1f6cc, 0x1f6cc], [0x1f6d0, 0x1f6d2], [0x1f6d5, 0x1f6d7],
  [0x1f6eb, 0x1f6ec], [0x1f6f4, 0x1f6fc], [0x1f7e0, 0x1f7eb], [0x1f90c, 0x1f93a], [0x1f93c, 0x1f945], [0x1f947, 0x1f9ff],
  [0x1fa70, 0x1faff], [0x20000, 0x3fffd],
];

function isZeroWidth(cp: number): boolean {
  return (
    cp < 0x20 || (cp >= 0x7f && cp < 0xa0) || (cp >= 0x300 && cp <= 0x36f) || (cp >= 0x1ab0 && cp <= 0x1aff) ||
    (cp >= 0x200b && cp <= 0x200f) || (cp >= 0x20d0 && cp <= 0x20ff) || (cp >= 0xfe00 && cp <= 0xfe0f) || cp === 0xfeff ||
    (cp >= 0x1f3fb && cp <= 0x1f3ff) || (cp >= 0xe0100 && cp <= 0xe01ef)
  );
}

function codePointWidth(cp: number): number {
  if (isZeroWidth(cp)) return 0;
  if (cp < 0x1100) return 1;
  for (const [a, b] of WIDE) if (cp >= a && cp <= b) return 2;
  return 1;
}

const SEGMENTER: Intl.Segmenter | null = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

function graphemeWidth(g: string): number {
  let max = 0;
  let sum = 0;
  for (const ch of g) {
    const w = codePointWidth(ch.codePointAt(0) ?? 0);
    max = Math.max(max, w);
    sum += w;
  }
  // Emoji con selettore di variazione (es. tasto «1️⃣»): si disegnano larghi.
  if (g.includes('️')) return 2;
  return SEGMENTER ? max : sum;
}

/** Larghezza visiva in colonne di un font a spaziatura fissa: CJK ed emoji valgono 2, i segni combinanti 0. Approssimata, ma stabile. */
export function displayWidth(s: string): number {
  if (SEGMENTER) {
    let w = 0;
    for (const { segment } of SEGMENTER.segment(s)) w += graphemeWidth(segment);
    return w;
  }
  let w = 0;
  for (const ch of s) w += codePointWidth(ch.codePointAt(0) ?? 0);
  return w;
}

// --- operazioni sulla griglia (immutabili) ---

export function emptyTable(cols = 3, rows = 2): MdTable {
  const c = Math.min(Math.max(cols, 1), MAX_COLS);
  return {
    header: Array.from({ length: c }, () => ''),
    rows: Array.from({ length: Math.min(rows, MAX_ROWS) }, () => Array.from({ length: c }, () => '')),
    aligns: Array.from({ length: c }, () => 'left' as Align),
  };
}

/** `r` = 0 è l'intestazione, da 1 in poi le righe del corpo. Indici fuori dalla tabella: nessuna modifica. */
export function setCell(t: MdTable, r: number, c: number, value: string): MdTable {
  if (c < 0 || c >= t.header.length) return t;
  if (r === 0) return { ...t, header: t.header.map((v, i) => (i === c ? value : v)) };
  if (r < 1 || r > t.rows.length) return t;
  return { ...t, rows: t.rows.map((row, i) => (i === r - 1 ? row.map((v, k) => (k === c ? value : v)) : row)) };
}

export function setAlign(t: MdTable, c: number, a: Align): MdTable {
  if (c < 0 || c >= t.aligns.length) return t;
  return { ...t, aligns: t.aligns.map((x, i) => (i === c ? a : x)) };
}

/** Inserisce una riga vuota dopo la riga `after` (0 = subito sotto l'intestazione). */
export function addRow(t: MdTable, after: number): MdTable {
  if (t.rows.length >= MAX_ROWS) return t;
  const at = Math.min(Math.max(after, 0), t.rows.length);
  const rows = [...t.rows];
  rows.splice(at, 0, t.header.map(() => ''));
  return { ...t, rows };
}

/** Toglie la riga `r` del corpo (r da 1). L'intestazione non si toglie. */
export function removeRow(t: MdTable, r: number): MdTable {
  if (r < 1 || r > t.rows.length) return t;
  return { ...t, rows: t.rows.filter((_, i) => i !== r - 1) };
}

/** Inserisce una colonna vuota dopo la colonna `after` (-1 = in testa). */
export function addCol(t: MdTable, after: number): MdTable {
  if (t.header.length >= MAX_COLS) return t;
  const at = Math.min(Math.max(after + 1, 0), t.header.length);
  const ins = <T>(arr: readonly T[], v: T): T[] => [...arr.slice(0, at), v, ...arr.slice(at)];
  return { header: ins(t.header, ''), rows: t.rows.map((row) => ins(row, '')), aligns: ins(t.aligns, 'left' as Align) };
}

/** Toglie la colonna `c`; l'ultima colonna rimasta non si toglie. */
export function removeCol(t: MdTable, c: number): MdTable {
  if (t.header.length <= 1 || c < 0 || c >= t.header.length) return t;
  const del = <T>(arr: readonly T[]): T[] => arr.filter((_, i) => i !== c);
  return { header: del(t.header), rows: t.rows.map(del), aligns: del(t.aligns) };
}

// --- esportazione ---

/** Testo di una cella in Markdown: `|` con la barra rovesciata, a capo come `<br>`. */
export function escapeCell(s: string): string {
  return s.replace(/\r\n|\r|\n/g, '<br>').replaceAll('|', '\\|').trim();
}

function pad(text: string, width: number, align: Align): string {
  const gap = Math.max(width - displayWidth(text), 0);
  if (align === 'right') return ' '.repeat(gap) + text;
  if (align === 'center') {
    const left = Math.floor(gap / 2);
    return ' '.repeat(left) + text + ' '.repeat(gap - left);
  }
  return text + ' '.repeat(gap);
}

function delimiter(width: number, align: Align): string {
  if (align === 'center') return ':' + '-'.repeat(width - 2) + ':';
  if (align === 'right') return '-'.repeat(width - 1) + ':';
  return '-'.repeat(width);
}

/** Tabella Markdown. Con `aligned` le colonne hanno la stessa larghezza visiva (minimo 3), altrimenti il testo è compatto. */
export function toMarkdown(t: MdTable, aligned = true): string {
  const cols = t.header.length;
  const head = t.header.map(escapeCell);
  const body = t.rows.map((r) => Array.from({ length: cols }, (_, c) => escapeCell(r[c] ?? '')));
  const widths = Array.from({ length: cols }, (_, c) =>
    aligned ? Math.max(3, displayWidth(head[c]), ...body.map((r) => displayWidth(r[c]))) : 3,
  );
  const line = (cells: string[]): string => '| ' + cells.map((x, c) => (aligned ? pad(x, widths[c], t.aligns[c]) : x)).join(' | ') + ' |';
  const delim = '| ' + widths.map((w, c) => delimiter(w, t.aligns[c])).join(' | ') + ' |';
  return [line(head), delim, ...body.map(line)].join('\n');
}

function unBr(s: string): string {
  return s.replace(/<br\s*\/?>/gi, '\n');
}

/** CSV (separatore virgola o punto e virgola) o TSV; le celle con separatore, virgolette o a capo vanno tra virgolette. */
export function toDelimited(t: MdTable, sep: ',' | ';' | '\t'): string {
  const cell = (raw: string): string => {
    const v = unBr(raw);
    if (sep === '\t') return /[\t\r\n"]/.test(v) ? '"' + v.replaceAll('"', '""').replaceAll('\t', ' ') + '"' : v;
    return v.includes(sep) || /["\r\n]/.test(v) || v !== v.trim() ? '"' + v.replaceAll('"', '""') + '"' : v;
  };
  const cols = t.header.length;
  const lines = [t.header, ...t.rows].map((r) => Array.from({ length: cols }, (_, c) => cell(r[c] ?? '')).join(sep));
  return lines.join('\n');
}

// --- importazione ---

function cleanCell(s: string): string {
  return s.replace(/\r\n|\r|\n/g, '<br>').replace(/[ \t]+/g, ' ').replace(/(?:\s*<br>\s*)+/g, '<br>').trim();
}

function fromMatrix(matrix: string[][], aligns?: Align[]): { table: MdTable; truncated: boolean } {
  const truncated = matrix.length - 1 > MAX_ROWS || matrix.some((r) => r.length > MAX_COLS);
  const cols = Math.min(Math.max(1, ...matrix.map((r) => r.length)), MAX_COLS);
  const fit = (r: string[]): string[] => Array.from({ length: cols }, (_, c) => cleanCell(r[c] ?? ''));
  const [head, ...rest] = matrix.length > 0 ? matrix : [[]];
  return {
    table: { header: fit(head), rows: rest.slice(0, MAX_ROWS).map(fit), aligns: Array.from({ length: cols }, (_, c) => aligns?.[c] ?? 'left') },
    truncated,
  };
}

function countOutsideQuotes(line: string, ch: string): number {
  let q = false;
  let n = 0;
  for (const c of line) {
    if (c === '"') q = !q;
    else if (!q && c === ch) n++;
  }
  return n;
}

/** CSV/TSV (RFC 4180: virgolette, `""`, a capo nelle celle). Il separatore si indovina dalla prima riga. */
export function parseDelimited(text: string): { matrix: string[][]; format: 'csv' | 'tsv' } {
  const first = text.split(/\r\n|\r|\n/).find((l) => l.trim() !== '') ?? '';
  const tabs = countOutsideQuotes(first, '\t');
  const commas = countOutsideQuotes(first, ',');
  const semis = countOutsideQuotes(first, ';');
  const sep = tabs > 0 ? '\t' : semis > commas ? ';' : ',';
  const matrix: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  let started = false;
  const endRow = (): void => {
    row.push(cur);
    if (row.some((c) => c.trim() !== '') || row.length > 1) matrix.push(row);
    row = [];
    cur = '';
    started = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += ch;
    } else if (ch === '"' && !started) {
      quoted = true;
      started = true;
    } else if (ch === sep) {
      row.push(cur);
      cur = '';
      started = false;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else {
      cur += ch;
      started = true;
    }
  }
  if (cur !== '' || row.length > 0) endRow();
  return { matrix, format: sep === '\t' ? 'tsv' : 'csv' };
}

function splitMdRow(line: string): string[] {
  const s = line.trim();
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (s[i] === '|') {
      cells.push(cur);
      cur = '';
    } else cur += s[i];
  }
  cells.push(cur);
  if (s.startsWith('|')) cells.shift();
  if (cur === '' && s.endsWith('|') && cells.length > 0) cells.pop();
  return cells.map((c) => c.trim());
}

const DELIM_CELL = /^:?-+:?$/;

function isDelimRow(line: string): boolean {
  if (!line.includes('-')) return false;
  const cells = splitMdRow(line);
  return cells.length > 0 && cells.every((c) => DELIM_CELL.test(c));
}

/** Prima tabella Markdown (stile GFM) del testo, se c'è. */
export function parseMarkdownTable(text: string): { matrix: string[][]; aligns: Align[] } | null {
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].includes('|') || !isDelimRow(lines[i + 1])) continue;
    const head = splitMdRow(lines[i]);
    const delim = splitMdRow(lines[i + 1]);
    if (head.length !== delim.length) continue;
    const aligns = delim.map((d): Align => (d.startsWith(':') && d.endsWith(':') ? 'center' : d.endsWith(':') ? 'right' : 'left'));
    const matrix = [head];
    for (let k = i + 2; k < lines.length && lines[k].trim() !== ''; k++) matrix.push(splitMdRow(lines[k]).slice(0, head.length)); // come GFM: le celle in più si scartano
    return { matrix, aligns };
  }
  return null;
}

/** Prima `<table>` di un frammento HTML (DOMParser: non esegue script). Colspan espansi, `<br>` come a capo, spazi bianchi del sorgente compattati. */
export function parseHtmlTable(html: string): { matrix: string[][]; aligns: Align[] } | null {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const table = doc.querySelector('table');
  if (!table) return null;
  for (const br of Array.from(table.querySelectorAll('br'))) br.replaceWith('\u0001');
  const matrix: string[][] = [];
  let aligns: Align[] = [];
  for (const tr of Array.from(table.rows)) {
    const cells: string[] = [];
    const al: Align[] = [];
    for (const td of Array.from(tr.cells)) {
      const span = Math.min(Math.max(td.colSpan || 1, 1), MAX_COLS);
      const a = (td.getAttribute('align') ?? td.style?.textAlign ?? '').toLowerCase();
      for (let k = 0; k < span; k++) {
        cells.push(k === 0 ? (td.textContent ?? '').replace(/\s+/g, ' ').replaceAll('\u0001', '<br>') : '');
        al.push(a === 'center' ? 'center' : a === 'right' ? 'right' : 'left');
      }
    }
    if (matrix.length === 0) aligns = al;
    matrix.push(cells);
  }
  return matrix.length > 0 ? { matrix, aligns } : null;
}

/** Riconosce il formato (tabella HTML, tabella Markdown, altrimenti CSV/TSV) e costruisce la tabella. */
export function importTable(raw: string): ImportResult {
  if (raw.length > MAX_INPUT_CHARS) return { ok: false, error: 'toolarge' };
  const text = raw.replace(/^﻿/, '');
  if (text.trim() === '') return { ok: false, error: 'empty' };
  if (/<table[\s>]/i.test(text)) {
    const h = parseHtmlTable(text);
    if (!h) return { ok: false, error: 'notable' };
    return { ok: true, format: 'html', ...fromMatrix(h.matrix, h.aligns) };
  }
  const md = parseMarkdownTable(text);
  if (md) return { ok: true, format: 'markdown', ...fromMatrix(md.matrix, md.aligns) };
  const d = parseDelimited(text);
  if (d.matrix.length === 0) return { ok: false, error: 'empty' };
  return { ok: true, format: d.format, ...fromMatrix(d.matrix) };
}
