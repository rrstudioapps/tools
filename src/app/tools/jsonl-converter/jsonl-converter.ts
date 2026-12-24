// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * JSONL/NDJSON ↔ array JSON ↔ CSV. Il testo di ogni record JSON si conserva com'è (solo senza spazi),
 * così i numeri oltre 2^53 e i decimali lunghi non cambiano passando da un formato JSON all'altro.
 */
import { flattenValue, guessDelimiter, neutralizeFormula, rowToRecord, typedCell, type Cell } from '../csv-json-converter/convert';

export type InputFormat = 'jsonl' | 'json' | 'csv';
export type OutputFormat = InputFormat;
export type CsvDelimiter = ',' | ';' | '\t';

export const MAX_BYTES = 30 * 1024 * 1024;
export const MAX_RECORDS = 200_000;
export const MAX_ERRORS = 100;
export const MAX_CSV_COLUMNS = 2000;
export const MAX_FIELDS = 200;
export const MAX_DISTINCT = 1000;

export interface JsonRecord {
  /** JSON valido su una riga. */
  raw: string;
  /** Valore letto; gli interi non rappresentabili sono testi con il prefisso `BIG`. */
  value: unknown;
}

export type ErrorCode = 'trailingComma' | 'singleQuote' | 'comment' | 'multiple' | 'unclosed' | 'invalid' | 'fields' | 'quote';

export interface LineError {
  /** Numero di riga (nel CSV: numero del record, intestazione compresa). */
  line: number;
  column?: number;
  code: ErrorCode;
}

export interface Parsed {
  records: JsonRecord[];
  /** Solo i primi `MAX_ERRORS`; `errorCount` li conta tutti. */
  errors: LineError[];
  errorCount: number;
}

export class JsonlError extends Error {
  constructor(
    readonly code: 'records' | 'columns' | 'json',
    readonly detail?: LineError,
  ) {
    super(code);
  }
}

// ---- Testo JSON senza perdere cifre ----

/** Percorre un JSON saltando le stringhe: `plain` riceve ogni carattere fuori dalle stringhe, `text` le stringhe intere. */
function scan(json: string, plain: (ch: string, index: number) => void, text: (literal: string) => void): void {
  for (let i = 0; i < json.length; i++) {
    if (json[i] !== '"') {
      plain(json[i], i);
      continue;
    }
    let j = i + 1;
    while (j < json.length && json[j] !== '"') j += json[j] === '\\' ? 2 : 1;
    text(json.slice(i, j + 1));
    i = j;
  }
}

/** Toglie spazi e a capo fuori dalle stringhe (il testo deve essere JSON valido). */
export function minifyJson(json: string): string {
  // un'espressione invece di `scan`: su un documento di molti MB non crea un elemento per carattere
  return json.replace(/"(?:[^"\\]+|\\.)*"|[ \t\n\r]+/g, (m) => (m.startsWith('"') ? m : ''));
}

/** Rientra un JSON già compatto, senza rileggere i numeri. */
export function indentJson(json: string, base = ''): string {
  const out: string[] = [];
  let depth = 0;
  let open = false;
  const newline = () => out.push('\n' + base + '  '.repeat(depth));
  scan(
    json,
    (ch) => {
      if (ch === '}' || ch === ']') {
        depth--;
        if (!open) newline();
        open = false;
        out.push(ch);
        return;
      }
      if (open) newline();
      open = ch === '{' || ch === '[';
      if (open) depth++;
      out.push(ch);
      if (ch === ',') newline();
      else if (ch === ':') out.push(' ');
    },
    (s) => {
      if (open) newline();
      open = false;
      out.push(s);
    },
  );
  return out.join('');
}

/** Elementi di primo livello di un array JSON compatto e valido. */
export function splitArray(json: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let start = 1;
  scan(
    json,
    (ch, i) => {
      if (ch === '[' || ch === '{') depth++;
      else if (ch === ']' || ch === '}') depth--;
      if ((ch === ',' && depth === 1) || (depth === 0 && i > start)) {
        items.push(json.slice(start, i));
        start = i + 1;
      }
    },
    () => {},
  );
  return items;
}

/** Marca gli interi che `JSON.parse` arrotonderebbe (il carattere NUL non compare nei testi comuni). */
export const BIG = '\u0000#';

/** Come `JSON.parse`, ma gli interi oltre 2^53 restano esatti come testo marcato. */
export function parseLossless(json: string): unknown {
  if (!/\d{16}/.test(json)) return JSON.parse(json);
  const out: string[] = [];
  let token = '';
  const flush = () => {
    if (/^-?\d{16,}$/.test(token) && !Number.isSafeInteger(Number(token))) out.push(`"\\u0000#${token}"`);
    else out.push(token);
    token = '';
  };
  scan(
    json,
    (ch) => {
      if (/[-+.0-9eE]/.test(ch)) token += ch;
      else {
        flush();
        out.push(ch);
      }
    },
    (s) => {
      flush();
      out.push(s);
    },
  );
  flush();
  return JSON.parse(out.join(''));
}

// ---- Errori ----

/** Posizione (indice) indicata dal messaggio del motore, se c'è. */
function errorPosition(e: unknown): number | undefined {
  const m = /position (\d+)/.exec(e instanceof Error ? e.message : '');
  return m ? Number(m[1]) : undefined;
}

/** Il motivo più probabile di un JSON non valido (i messaggi dei motori cambiano e sono solo in inglese). */
export function diagnose(text: string): ErrorCode {
  let bare = '';
  let depth = 0;
  let multiple = false;
  let closed = false;
  scan(
    text,
    (ch) => {
      bare += ch;
      if (/\s/.test(ch)) return;
      if (closed && ch !== ',' && ch !== ']' && ch !== '}') multiple = true;
      if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') depth--;
      closed = depth === 0 && (ch === '}' || ch === ']');
    },
    (s) => {
      bare += '""';
      if (closed) multiple = true;
      closed = false;
      if (s.length < 2 || !s.endsWith('"')) depth++;
    },
  );
  if (/,\s*[}\]]/.test(bare)) return 'trailingComma';
  if (bare.includes("'")) return 'singleQuote';
  if (/\/\/|\/\*/.test(bare)) return 'comment';
  if (multiple) return 'multiple';
  if (depth > 0) return 'unclosed';
  return 'invalid';
}

function addError(p: Parsed, error: LineError): void {
  p.errorCount++;
  if (p.errors.length < MAX_ERRORS) p.errors.push(error);
}

function addRecord(p: Parsed, record: JsonRecord): void {
  if (p.records.length >= MAX_RECORDS) throw new JsonlError('records');
  p.records.push(record);
}

const emptyParsed = (): Parsed => ({ records: [], errors: [], errorCount: 0 });

// ---- JSONL a pezzi ----

/** Lettore JSONL: riceve il testo a pezzi, anche spezzato a metà riga. Le righe vuote si saltano. */
export class JsonlReader {
  readonly parsed = emptyParsed();
  private rest = '';
  private line = 0;

  push(chunk: string): void {
    const parts = chunk.split('\n');
    parts[0] = this.rest + parts[0];
    this.rest = parts.pop() ?? '';
    for (const part of parts) this.read(part);
  }

  end(): Parsed {
    if (this.rest !== '') this.read(this.rest);
    this.rest = '';
    return this.parsed;
  }

  private read(line: string): void {
    this.line++;
    const text = (this.line === 1 ? line.replace(/^\uFEFF/, '') : line).trim();
    if (text === '') return;
    let value: unknown;
    try {
      JSON.parse(text);
      value = parseLossless(text);
    } catch {
      let column: number | undefined;
      try {
        JSON.parse(text);
      } catch (e) {
        const at = errorPosition(e);
        // la colonna si riferisce alla riga originale, spazi iniziali compresi
        if (at !== undefined) column = at + 1 + (line.length - line.trimStart().length);
      }
      addError(this.parsed, { line: this.line, column, code: diagnose(text) });
      return;
    }
    addRecord(this.parsed, { raw: minifyJson(text), value });
  }
}

export function parseJsonl(text: string): Parsed {
  const reader = new JsonlReader();
  reader.push(text);
  return reader.end();
}

// ---- Array JSON ----

/** Un documento JSON: se è un array ogni elemento è un record, altrimenti il record è uno solo. */
export function parseJson(text: string): Parsed {
  const clean = text.replace(/^\uFEFF/, '').trim();
  const parsed = emptyParsed();
  if (clean === '') return parsed;
  try {
    JSON.parse(clean);
  } catch (e) {
    const at = errorPosition(e);
    const before = at === undefined ? undefined : clean.slice(0, at).split('\n');
    const lead = text.slice(0, text.indexOf(clean[0])).split('\n').length - 1;
    throw new JsonlError('json', {
      line: before ? lead + before.length : 0,
      column: before ? before[before.length - 1].length + 1 : undefined,
      code: diagnose(clean),
    });
  }
  const compact = minifyJson(clean);
  for (const raw of compact.startsWith('[') ? splitArray(compact) : [compact]) addRecord(parsed, { raw, value: parseLossless(raw) });
  return parsed;
}

// ---- CSV ----

export interface CsvInputOptions {
  /** Numeri e true/false riconosciuti (solo se la conversione è esatta). */
  typed: boolean;
  /** Intestazioni `a.b` → oggetti annidati. */
  nested: boolean;
}

const UNSAFE_KEY = /(^|\.)(__proto__|constructor|prototype)(\.|$)/;

/** CSV con intestazione → un oggetto per riga. */
export async function parseCsv(text: string, o: CsvInputOptions): Promise<Parsed> {
  const Papa = (await import('papaparse')).default;
  const clean = text.replace(/^\uFEFF/, '');
  const result = Papa.parse<string[]>(clean, { header: false, dynamicTyping: false, skipEmptyLines: true, delimiter: guessDelimiter(clean) });
  const parsed = emptyParsed();
  if (result.errors.some((e) => e.code === 'MissingQuotes')) addError(parsed, { line: result.data.length, code: 'quote' });
  if (result.data.length === 0) return parsed;
  const [header, ...rows] = result.data;
  if (header.length > MAX_CSV_COLUMNS) throw new JsonlError('columns');
  const seen = new Set<string>();
  const columns = header.map((h, i) => {
    const base = h.trim() === '' ? `col${i + 1}` : h;
    let name = base;
    for (let n = 2; seen.has(name); n++) name = `${base}_${n}`;
    seen.add(name);
    return name;
  });
  // mai ricostruire percorsi che scriverebbero nel prototipo degli oggetti
  const nested = o.nested && !columns.some((c) => UNSAFE_KEY.test(c));
  rows.forEach((row, i) => {
    if (row.length !== columns.length) addError(parsed, { line: i + 2, code: 'fields' });
    const cells: Cell[] = columns.map((_, c) => (o.typed ? typedCell(row[c] ?? '') : (row[c] ?? '')));
    const value = rowToRecord(columns, cells, nested);
    addRecord(parsed, { raw: JSON.stringify(value), value });
  });
  return parsed;
}

export interface CsvOutputOptions {
  delimiter: CsvDelimiter;
  /** Oggetti e array annidati in colonne `a.b`; altrimenti restano JSON nella cella. */
  flatten: boolean;
  neutralize: boolean;
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

const unmark = (s: string): string => (s.startsWith(BIG) ? s.slice(BIG.length) : s);

function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return unmark(v);
  // dentro oggetti non appiattiti gli interi grandi tornano numeri, senza virgolette
  return typeof v === 'object' ? JSON.stringify(v).replace(/"\\u0000#(-?\d+)"/g, '$1') : String(v);
}

function toRow(value: unknown, flatten: boolean): Record<string, unknown> {
  if (!isObject(value) && !(flatten && Array.isArray(value))) return { value };
  return flatten ? flattenValue(value, '', Object.create(null) as Record<string, Cell>) : (value as Record<string, unknown>);
}

/** Record → CSV con le colonne nell'ordine in cui compaiono. */
export function toCsv(records: readonly JsonRecord[], o: CsvOutputOptions): string {
  const columns = new Set<string>();
  const rows = records.map((r) => {
    const row = toRow(r.value, o.flatten);
    for (const k of Object.keys(row)) columns.add(k);
    if (columns.size > MAX_CSV_COLUMNS) throw new JsonlError('columns');
    return row;
  });
  if (columns.size === 0) return '';
  const names = [...columns];
  const escape = (s: string): string => {
    const t = o.neutralize ? neutralizeFormula(s) : s;
    return t.includes(o.delimiter) || /["\r\n]|^ | $/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  const lines = [names.map(escape).join(o.delimiter)];
  for (const row of rows) lines.push(names.map((n) => escape(cellText(Object.hasOwn(row, n) ? row[n] : undefined))).join(o.delimiter));
  return lines.join('\r\n') + '\r\n';
}

export function toJsonl(records: readonly JsonRecord[]): string {
  return records.length ? records.map((r) => r.raw).join('\n') + '\n' : '';
}

export function toJsonArray(records: readonly JsonRecord[], pretty: boolean): string {
  if (records.length === 0) return '[]\n';
  if (!pretty) return `[${records.map((r) => r.raw).join(',')}]\n`;
  return `[\n${records.map((r) => '  ' + indentJson(r.raw, '  ')).join(',\n')}\n]\n`;
}

// ---- Riconoscimento del formato ----

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Formato dal testo (o dal suo inizio, con `complete` falso) e dal nome del file.
 * Più righe che sono ciascuna un JSON = JSONL; un solo array o un documento su più righe = JSON.
 */
export function detectFormat(text: string, fileName = '', complete = true): InputFormat {
  if (/\.(jsonl|ndjson)$/i.test(fileName)) return 'jsonl';
  if (/\.(csv|tsv)$/i.test(fileName)) return 'csv';
  if (/\.json$/i.test(fileName)) return 'json';
  const clean = text.replace(/^\uFEFF/, '').trimStart();
  const end = clean.indexOf('\n');
  if (end < 0 && !complete) return 'json';
  const first = (end < 0 ? clean : clean.slice(0, end)).trim();
  const more = end >= 0 && clean.slice(end).trim() !== '';
  if (isJson(first)) {
    if (first.startsWith('{')) return 'jsonl';
    if (first.startsWith('[')) return more ? 'jsonl' : 'json';
    return more ? 'jsonl' : 'json';
  }
  if (first.startsWith('[')) return 'json';
  // un oggetto aperto e non chiuso sulla prima riga è un documento su più righe
  if (first.startsWith('{')) return /^\{\s*("|$)/.test(first) && diagnose(first) === 'unclosed' ? 'json' : 'jsonl';
  return 'csv';
}

// ---- Statistiche dei campi ----

export type ValueType = 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array';

export interface FieldStat {
  path: string;
  /** Record che hanno il campo. */
  present: number;
  types: Partial<Record<ValueType, number>>;
  /** Valori semplici diversi; `MAX_DISTINCT` significa «almeno». */
  distinct: number;
  example: string;
}

export interface Stats {
  fields: FieldStat[];
  records: number;
  /** Altri campi oltre `MAX_FIELDS` non sono elencati. */
  truncated: boolean;
}

const typeOf = (v: unknown): ValueType => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'string') return v.startsWith(BIG) ? 'number' : 'string';
  return typeof v as 'number' | 'boolean' | 'object';
};

/** Campi (anche annidati, `a.b`, fino a tre livelli) con presenza, tipi e valori diversi. */
export function fieldStats(records: readonly JsonRecord[]): Stats {
  const fields = new Map<string, { stat: FieldStat; values: Set<string> }>();
  let truncated = false;
  const visit = (path: string, value: unknown, depth: number): void => {
    let f = fields.get(path);
    if (!f) {
      if (fields.size >= MAX_FIELDS) {
        truncated = true;
        return;
      }
      f = { stat: { path, present: 0, types: {}, distinct: 0, example: '' }, values: new Set() };
      fields.set(path, f);
    }
    const type = typeOf(value);
    f.stat.present++;
    f.stat.types[type] = (f.stat.types[type] ?? 0) + 1;
    if (type !== 'object' && type !== 'array' && type !== 'null') {
      const text = cellText(value);
      if (f.values.size < MAX_DISTINCT) f.values.add(`${type}:${text}`);
      if (!f.stat.example) f.stat.example = text.length > 60 ? text.slice(0, 60) + '…' : text;
    }
    if (isObject(value) && depth < 3) for (const [k, v] of Object.entries(value)) visit(`${path}.${k}`, v, depth + 1);
  };
  for (const r of records) {
    if (isObject(r.value)) for (const [k, v] of Object.entries(r.value)) visit(k, v, 1);
  }
  return {
    fields: [...fields.values()].map((f) => ({ ...f.stat, distinct: f.values.size })),
    records: records.length,
    truncated,
  };
}

/** Nome del file scaricato: quello di partenza con la nuova estensione. */
export function outputFileName(source: string, format: OutputFormat): string {
  const base = source.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '_').trim();
  return `${base || 'data'}.${format}`;
}
