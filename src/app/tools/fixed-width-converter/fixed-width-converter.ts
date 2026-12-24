// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura: file a larghezza fissa ↔ righe e colonne. Le posizioni contano i caratteri (punti di codice), da 1.

export type Align = 'left' | 'right';
export interface Column {
  name: string;
  start: number;
  length: number;
  align: Align;
  pad: string;
}

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_LINES = 100_000;
export const MAX_COLUMNS = 200;
export const MAX_WIDTH = 10_000;
export const MAX_NAME = 60;
/** Segnalazioni conservate al massimo (i totali restano esatti). */
export const MAX_ISSUES = 200;

export class FixedError extends Error {
  constructor(readonly code: 'tooBig' | 'tooManyLines' | 'layout') {
    super(code);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Tracciato

export interface LayoutError {
  /** Indice della colonna (0 = prima). */
  index: number;
  code: 'name' | 'start' | 'length' | 'pad' | 'overlap' | 'tooMany' | 'empty';
}

export function validateLayout(cols: readonly Column[]): LayoutError[] {
  if (cols.length === 0) return [{ index: 0, code: 'empty' }];
  if (cols.length > MAX_COLUMNS) return [{ index: MAX_COLUMNS, code: 'tooMany' }];
  const errors: LayoutError[] = [];
  const names = new Set<string>();
  cols.forEach((c, index) => {
    const name = c.name.trim();
    if (name === '' || name.length > MAX_NAME || names.has(name)) errors.push({ index, code: 'name' });
    names.add(name);
    const startOk = Number.isInteger(c.start) && c.start >= 1 && c.start <= MAX_WIDTH;
    if (!startOk) errors.push({ index, code: 'start' });
    if (!Number.isInteger(c.length) || c.length < 1 || (startOk && c.start + c.length - 1 > MAX_WIDTH)) errors.push({ index, code: 'length' });
    if ([...c.pad].length !== 1 || c.pad === '\n' || c.pad === '\r') errors.push({ index, code: 'pad' });
  });
  if (errors.length === 0) {
    const order = cols.map((c, index) => ({ c, index })).sort((a, b) => a.c.start - b.c.start);
    let end = 0;
    for (const { c, index } of order) {
      if (c.start <= end) errors.push({ index, code: 'overlap' });
      end = Math.max(end, c.start + c.length - 1);
    }
  }
  return errors;
}

export const layoutWidth = (cols: readonly Column[]): number => cols.reduce((w, c) => Math.max(w, c.start + c.length - 1), 0);

export function layoutToJson(cols: readonly Column[]): string {
  return JSON.stringify({ columns: cols.map(({ name, start, length, align, pad }) => ({ name, start, length, align, pad })) }, null, 2);
}

/** Legge un tracciato in JSON; `start` mancante = subito dopo la colonna precedente. */
export function layoutFromJson(text: string): Column[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new FixedError('layout');
  }
  const list = Array.isArray(data) ? data : (data as { columns?: unknown } | null)?.columns;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_COLUMNS) throw new FixedError('layout');
  let next = 1;
  const cols = list.map((item: unknown): Column => {
    const o = (item ?? {}) as Record<string, unknown>;
    const col: Column = {
      name: typeof o['name'] === 'string' ? o['name'] : '',
      start: typeof o['start'] === 'number' ? o['start'] : next,
      length: typeof o['length'] === 'number' ? o['length'] : 0,
      align: o['align'] === 'right' ? 'right' : 'left',
      pad: typeof o['pad'] === 'string' ? o['pad'] : ' ',
    };
    next = col.start + col.length;
    return col;
  });
  if (validateLayout(cols).length) throw new FixedError('layout');
  return cols;
}

// ---------------------------------------------------------------------------------------------------------------
// Lettura

export function splitLines(text: string): string[] {
  const lines = text.replace(/^﻿/, '').split(/\r\n|\n|\r/);
  // il file può finire con un a capo (o con il carattere di fine file DOS)
  while (lines.length && (lines[lines.length - 1] === '' || lines[lines.length - 1] === '\u001a')) lines.pop();
  if (lines.length > MAX_LINES) throw new FixedError('tooManyLines');
  return lines;
}

export interface Issue {
  line: number;
  /** Riga corta, riga lunga con testo oltre il tracciato, testo fra due colonne. */
  kind: 'short' | 'long' | 'gap';
  length: number;
}

export interface ParsedFixed {
  rows: string[][];
  issues: Issue[];
  totals: Record<Issue['kind'], number>;
}

/** Toglie il riempimento dal lato opposto all'allineamento; con lo zero mantiene il segno e almeno una cifra. */
export function unpad(value: string, align: Align, pad: string): string {
  const chars = [...value];
  if (align === 'left') {
    while (chars.length && chars[chars.length - 1] === pad) chars.pop();
    return chars.join('');
  }
  const sign = pad === '0' && (chars[0] === '-' || chars[0] === '+') ? chars.shift()! : '';
  let i = 0;
  while (i < chars.length && chars[i] === pad) i++;
  // «000» è il numero zero, non un campo vuoto; «000.50» resta «0.50»
  if (pad === '0' && i > 0 && (i === chars.length || chars[i] === '.' || chars[i] === ',')) i--;
  return sign + chars.slice(i).join('');
}

export function parseFixed(lines: readonly string[], cols: readonly Column[], trim: boolean): ParsedFixed {
  if (validateLayout(cols).length) throw new FixedError('layout');
  const width = layoutWidth(cols);
  const covered = new Uint8Array(width);
  for (const c of cols) covered.fill(1, c.start - 1, c.start - 1 + c.length);
  const out: ParsedFixed = { rows: [], issues: [], totals: { short: 0, long: 0, gap: 0 } };
  lines.forEach((line, i) => {
    const chars = [...line];
    const note = (kind: Issue['kind']): void => {
      out.totals[kind]++;
      if (out.issues.length < MAX_ISSUES) out.issues.push({ line: i + 1, kind, length: chars.length });
    };
    if (chars.length < width) note('short');
    if (chars.length > width && chars.slice(width).join('').trim() !== '') note('long');
    if (chars.slice(0, width).some((ch, p) => !covered[p] && ch !== ' ')) note('gap');
    out.rows.push(
      cols.map((c) => {
        const raw = chars.slice(c.start - 1, c.start - 1 + c.length).join('');
        return trim ? unpad(raw, c.align, c.pad) : raw;
      }),
    );
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Scrittura

/** Associa le colonne del CSV al tracciato: per nome se c'è l'intestazione, altrimenti per posizione. */
export function mapRecords(rows: readonly string[][], cols: readonly Column[], header: boolean): { records: string[][]; missing: string[]; ignored: number } {
  if (!header) {
    const ignored = rows.reduce((n, r) => Math.max(n, r.length - cols.length), 0);
    return { records: rows.map((r) => cols.map((_, i) => r[i] ?? '')), missing: [], ignored };
  }
  const names = (rows[0] ?? []).map((n) => n.trim());
  const index = cols.map((c) => names.indexOf(c.name.trim()));
  return {
    records: rows.slice(1).map((r) => index.map((i) => (i < 0 ? '' : (r[i] ?? '')))),
    missing: cols.filter((_, i) => index[i] < 0).map((c) => c.name),
    ignored: names.filter((_, i) => !index.includes(i)).length,
  };
}

export interface Overflow {
  row: number;
  column: string;
  value: string;
  length: number;
}

export interface WrittenFixed {
  lines: string[];
  overflows: Overflow[];
  overflowCount: number;
  /** Valori con a capo o tabulazioni, sostituiti da spazi. */
  cleaned: number;
}

export function writeFixed(records: readonly string[][], cols: readonly Column[]): WrittenFixed {
  if (validateLayout(cols).length) throw new FixedError('layout');
  if (records.length > MAX_LINES) throw new FixedError('tooManyLines');
  const width = layoutWidth(cols);
  if (width * records.length > MAX_BYTES * 2) throw new FixedError('tooBig');
  const out: WrittenFixed = { lines: [], overflows: [], overflowCount: 0, cleaned: 0 };
  records.forEach((record, r) => {
    const line: string[] = new Array<string>(width).fill(' ');
    cols.forEach((c, i) => {
      let value = record[i] ?? '';
      if (/[\r\n\t]/.test(value)) {
        value = value.replace(/\r\n|[\r\n\t]/g, ' ');
        out.cleaned++;
      }
      let chars = [...value];
      if (chars.length > c.length) {
        out.overflowCount++;
        if (out.overflows.length < MAX_ISSUES) out.overflows.push({ row: r + 1, column: c.name, value: value.slice(0, 80), length: c.length });
        chars = chars.slice(0, c.length);
      }
      const fill = new Array<string>(c.length - chars.length).fill(c.pad);
      let cell: string[];
      if (c.align === 'left') cell = [...chars, ...fill];
      // con lo zero il segno resta davanti: -000012
      else if (c.pad === '0' && (chars[0] === '-' || chars[0] === '+')) cell = [chars[0], ...fill, ...chars.slice(1)];
      else cell = [...fill, ...chars];
      cell.forEach((ch, k) => (line[c.start - 1 + k] = ch));
    });
    out.lines.push(line.join(''));
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Proposta automatica e righello

/** Cerca le posizioni vuote in tutte le righe: ogni blocco di posizioni usate diventa una colonna. */
export function proposeColumns(lines: readonly string[], header: boolean): Column[] {
  const sample = lines.slice(0, 1000).map((l) => [...l.slice(0, MAX_WIDTH)]).filter((l) => l.length > 0);
  const body = header && sample.length > 1 ? sample.slice(1) : sample;
  const width = sample.reduce((w, l) => Math.max(w, l.length), 0);
  const used = (p: number): boolean => sample.some((l) => p < l.length && l[p] !== ' ');
  const runs: { from: number; to: number; right: boolean }[] = [];
  for (let p = 0; p < width; p++) {
    if (!used(p)) continue;
    const from = p;
    while (p < width && used(p)) p++;
    const segments = body.map((l) => l.slice(from, p).join('')).filter((s) => s.trim() !== '');
    const right =
      segments.length > 0 &&
      segments.every((s) => s.length === p - from && !s.endsWith(' ')) &&
      segments.some((s) => s.startsWith(' ') || /^0\d/.test(s));
    runs.push({ from, to: p, right });
    if (runs.length === MAX_COLUMNS) break;
  }
  // lo spazio fra due blocchi va alla colonna che vi si estende: a destra di quella a sinistra, a sinistra di quella a destra
  const starts = runs.map((r, i) => (i === 0 ? 0 : r.right && !runs[i - 1].right ? runs[i - 1].to + (r.from - runs[i - 1].to > 1 ? 1 : 0) : runs[i - 1].right ? runs[i - 1].to : r.from));
  const seen = new Set<string>();
  return runs.map((r, i) => {
    const start = starts[i];
    const end = i + 1 < runs.length ? starts[i + 1] : width;
    let name = header ? (sample[0]?.slice(start, end).join('').trim().slice(0, MAX_NAME) ?? '') : '';
    if (name === '' || seen.has(name)) name = `col${i + 1}`;
    seen.add(name);
    const zero = r.right && body.some((l) => l[r.from] === '0' && l[r.from + 1] !== undefined && l[r.from + 1] !== ' ');
    return { name, start: start + 1, length: end - start, align: r.right ? 'right' : 'left', pad: zero ? '0' : ' ' };
  });
}

/** Righello: decine, unità e inizio delle colonne («|», poi «-» fino alla fine). */
export function ruler(width: number, cols: readonly Column[]): [string, string, string] {
  const w = Math.min(Math.max(width, 0), 400);
  const tens = Array.from({ length: w }, (_, i) => ((i + 1) % 10 === 0 ? String(((i + 1) / 10) % 10) : ' ')).join('');
  const units = Array.from({ length: w }, (_, i) => String((i + 1) % 10)).join('');
  const marks = new Array<string>(w).fill(' ');
  for (const c of cols) {
    if (!Number.isInteger(c.start) || !Number.isInteger(c.length) || c.start < 1) continue;
    for (let p = c.start - 1; p < Math.min(w, c.start - 1 + c.length); p++) marks[p] = p === c.start - 1 ? '|' : '-';
  }
  return [tens, units, marks.join('')];
}

// ---------------------------------------------------------------------------------------------------------------
// Codifiche

export type Encoding = 'utf-8' | 'windows-1252';

/** Caratteri di Windows-1252 da 0x80 a 0x9F (i byte non assegnati restano il controllo corrispondente). */
const HIGH = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

export function decodeBytes(bytes: Uint8Array, encoding: Encoding | 'auto'): { text: string; encoding: Encoding } {
  if (bytes.length > MAX_BYTES) throw new FixedError('tooBig');
  if (encoding !== 'windows-1252') {
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
    } catch {
      if (encoding === 'utf-8') return { text: new TextDecoder('utf-8').decode(bytes), encoding };
    }
  }
  const out: string[] = [];
  for (const b of bytes) out.push(b >= 0x80 && b < 0xa0 ? HIGH[b - 0x80] : String.fromCharCode(b));
  return { text: out.join(''), encoding: 'windows-1252' };
}

/** `unmappable`: caratteri che la codifica non ha, scritti come «?». */
export function encodeText(text: string, encoding: Encoding): { bytes: Uint8Array; unmappable: string[] } {
  if (encoding === 'utf-8') return { bytes: new TextEncoder().encode(text), unmappable: [] };
  const bytes: number[] = [];
  const unmappable = new Set<string>();
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    const high = HIGH.indexOf(ch);
    if (high >= 0) bytes.push(0x80 + high);
    else if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) bytes.push(code);
    else {
      bytes.push(0x3f);
      unmappable.add(ch);
    }
  }
  return { bytes: Uint8Array.from(bytes), unmappable: [...unmappable] };
}
