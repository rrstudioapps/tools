// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Da righe CSV a CREATE TABLE + INSERT: deduzione dei tipi e scrittura per dialetto. */
import { guessDelimiter } from '../csv-json-converter/convert';
import type { Delimiter } from '../csv-json-converter/convert-io';

export const DIALECTS = ['postgresql', 'mysql', 'sqlite', 'sqlserver'] as const;
export type Dialect = (typeof DIALECTS)[number];
export type DateOrder = 'iso' | 'dmy' | 'mdy';
export type NameStyle = 'keep' | 'snake';
export type ColumnKind = 'integer' | 'bigint' | 'decimal' | 'date' | 'datetime' | 'boolean' | 'text';

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 100_000;
export const MAX_COLUMNS = 1000;
export const MAX_BATCH = 1000;

export class CsvSqlError extends Error {
  constructor(readonly code: 'empty' | 'quote' | 'rows' | 'columns') {
    super(code);
  }
}

export interface CsvData {
  rows: string[][];
  delimiter: Delimiter;
}

export interface Options {
  dialect: Dialect;
  table: string;
  header: boolean;
  infer: boolean;
  create: boolean;
  emptyAsNull: boolean;
  batch: number;
  names: NameStyle;
  dates: DateOrder;
}

export interface Column {
  name: string;
  kind: ColumnKind;
  sqlType: string;
  nulls: number;
}

export interface Result {
  sql: string;
  columns: Column[];
  rows: number;
  /** Righe con un numero di campi diverso dall'intestazione. */
  ragged: number;
}

/** CSV → righe di testo. Le righe fatte di soli separatori restano (sono righe di NULL). */
export async function readCsv(text: string, delimiter: Delimiter | 'auto'): Promise<CsvData> {
  const Papa = (await import('papaparse')).default;
  const clean = text.replace(/^\uFEFF/, '');
  const delim = delimiter === 'auto' ? guessDelimiter(clean) : delimiter;
  const result = Papa.parse<string[]>(clean, { header: false, dynamicTyping: false, skipEmptyLines: true, delimiter: delim });
  if (result.errors.some((e) => e.code === 'MissingQuotes')) throw new CsvSqlError('quote');
  return { rows: result.data, delimiter: delim };
}

// ---- Riconoscimento dei valori ----

const INTEGER = /^-?(0|[1-9]\d*)$/;
const DECIMAL_DOT = /^-?(0|[1-9]\d*)\.\d+$/;
const DECIMAL_COMMA = /^-?(0|[1-9]\d*),\d+$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SLASH_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const DATETIME = /^(\d{4}-\d{2}-\d{2})[ T]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(\.\d{1,6})?)?$/;

function validDate(y: number, m: number, d: number): boolean {
  if (y < 1000 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Data riconosciuta → `aaaa-mm-gg`, altrimenti null. */
export function parseDate(value: string, order: DateOrder): string | null {
  let y: number;
  let m: number;
  let d: number;
  const iso = ISO_DATE.exec(value);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else {
    const s = order === 'iso' ? null : SLASH_DATE.exec(value);
    if (!s) return null;
    [d, m] = order === 'dmy' ? [Number(s[1]), Number(s[2])] : [Number(s[2]), Number(s[1])];
    y = Number(s[3]);
  }
  if (!validDate(y, m, d)) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Data e ora senza fuso → `aaaa-mm-gg hh:mm:ss[.f]`. Con fuso orario resta testo, per non perderlo. */
export function parseDateTime(value: string): string | null {
  const t = DATETIME.exec(value);
  if (!t || parseDate(t[1], 'iso') === null) return null;
  return `${t[1]} ${t[2]}:${t[3]}:${t[4] ?? '00'}${t[5] ?? ''}`;
}

const INT32_MIN = -2147483648n;
const INT32_MAX = 2147483647n;
const INT64_MIN = -9223372036854775808n;
const INT64_MAX = 9223372036854775807n;

export interface Analysis {
  kind: ColumnKind;
  /** Cifre totali e decimali (solo per i decimali). */
  precision: number;
  scale: number;
  /** Lunghezza del valore più lungo (unità UTF-16). */
  length: number;
  /** Byte UTF-8 del valore più lungo (serve solo a MySQL). */
  bytes: number;
  nulls: number;
  fraction: boolean;
  /** Separatore decimale trovato nella colonna. */
  comma: boolean;
}

/**
 * Tipo di una colonna: vale per tutti i valori non vuoti o si ripiega su testo.
 * `commaAllowed`: la virgola decimale si accetta solo se il CSV non usa la virgola come separatore.
 */
export function analyzeColumn(values: readonly string[], opts: { infer: boolean; dates: DateOrder; commaAllowed: boolean }): Analysis {
  const encoder = new TextEncoder();
  let length = 0;
  let bytes = 0;
  let nulls = 0;
  let filled = 0;
  let ints = 0;
  let dots = 0;
  let commas = 0;
  let dates = 0;
  let datetimes = 0;
  let booleans = 0;
  let intDigits = 1;
  let scale = 0;
  let wide = false;
  let huge = false;
  let fraction = false;

  for (const v of values) {
    if (v === '') {
      nulls++;
      continue;
    }
    filled++;
    if (v.length > length) length = v.length;
    // oltre 16000 unità si può superare il limite in byte di TEXT di MySQL
    if (v.length > 16000) bytes = Math.max(bytes, encoder.encode(v).length);
    if (!opts.infer) continue;
    const isInt = INTEGER.test(v);
    const isDot = !isInt && DECIMAL_DOT.test(v);
    const isComma = !isInt && !isDot && opts.commaAllowed && DECIMAL_COMMA.test(v);
    if (isInt || isDot || isComma) {
      const [whole, dec = ''] = v.replace('-', '').split(/[.,]/);
      intDigits = Math.max(intDigits, whole.length);
      scale = Math.max(scale, dec.length);
      if (isInt) {
        ints++;
        if (whole.length > 19) huge = true;
        else {
          const n = BigInt(v);
          if (n < INT64_MIN || n > INT64_MAX) huge = true;
          else if (n < INT32_MIN || n > INT32_MAX) wide = true;
        }
      } else if (isDot) dots++;
      else commas++;
    } else if (/^(true|false)$/i.test(v)) booleans++;
    else if (parseDate(v, opts.dates) !== null) dates++;
    else {
      const dt = parseDateTime(v);
      if (dt !== null) {
        datetimes++;
        if (dt.includes('.')) fraction = true;
      }
    }
  }

  let kind: ColumnKind = 'text';
  const precision = intDigits + scale;
  if (opts.infer && filled > 0) {
    const numbers = ints + dots + commas;
    if (numbers === filled && !(dots > 0 && commas > 0)) {
      if (dots + commas === 0 && !huge) kind = wide ? 'bigint' : 'integer';
      else if (precision <= 38 && scale <= 30) kind = 'decimal';
    } else if (booleans === filled) kind = 'boolean';
    else if (dates === filled) kind = 'date';
    // date e date-ore mescolate: diventano tutte date-ore a mezzanotte
    else if (datetimes > 0 && datetimes + dates === filled) kind = 'datetime';
  }
  return { kind, precision, scale, length, bytes, nulls, fraction, comma: commas > 0 };
}

export function sqlType(a: Analysis, dialect: Dialect, columns: number): string {
  if (dialect === 'sqlite') {
    if (a.kind === 'integer' || a.kind === 'bigint' || a.kind === 'boolean') return 'INTEGER';
    return a.kind === 'decimal' ? 'NUMERIC' : 'TEXT';
  }
  switch (a.kind) {
    case 'integer':
      return dialect === 'postgresql' ? 'INTEGER' : 'INT';
    case 'bigint':
      return 'BIGINT';
    case 'decimal':
      return `${dialect === 'postgresql' ? 'NUMERIC' : 'DECIMAL'}(${a.precision}, ${a.scale})`;
    case 'boolean':
      return dialect === 'sqlserver' ? 'BIT' : 'BOOLEAN';
    case 'date':
      return 'DATE';
    case 'datetime':
      if (dialect === 'postgresql') return 'TIMESTAMP';
      if (dialect === 'sqlserver') return 'DATETIME2';
      return a.fraction ? 'DATETIME(6)' : 'DATETIME';
    case 'text':
      if (dialect === 'postgresql') return 'TEXT';
      if (dialect === 'sqlserver') return a.length <= 255 ? 'NVARCHAR(255)' : a.length <= 4000 ? 'NVARCHAR(4000)' : 'NVARCHAR(MAX)';
      // con molte colonne i VARCHAR superano il limite di dimensione della riga di MySQL
      if (a.length <= 255 && columns <= 60) return 'VARCHAR(255)';
      return a.bytes > 65535 ? 'MEDIUMTEXT' : 'TEXT';
  }
}

// ---- Identificatori e testi ----

const IDENTIFIER_LIMIT: Record<Dialect, number> = { postgresql: 63, mysql: 64, sqlite: 255, sqlserver: 128 };

/** Accorcia senza spezzare un carattere; PostgreSQL conta i byte, gli altri i caratteri. */
function cut(name: string, dialect: Dialect, reserve = 0): string {
  const limit = IDENTIFIER_LIMIT[dialect] - reserve;
  const encoder = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of name) {
    size += dialect === 'postgresql' ? encoder.encode(ch).length : ch.length;
    if (size > limit) break;
    out += ch;
  }
  return out.trimEnd();
}

export function snakeCase(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '');
}

function cleanName(raw: string, style: NameStyle): string {
  // eslint-disable-next-line no-control-regex
  const flat = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return style === 'snake' ? snakeCase(flat) : flat;
}

/** Nomi di colonna non vuoti, entro il limite del dialetto e unici anche ignorando le maiuscole. */
export function columnNames(raw: readonly string[], dialect: Dialect, style: NameStyle): string[] {
  const used = new Set<string>();
  return raw.map((r, i) => {
    const base = cleanName(r, style) || `col${i + 1}`;
    let name = cut(base, dialect);
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${cut(base, dialect, String(n).length + 1)}_${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

export function quoteIdentifier(name: string, dialect: Dialect): string {
  if (dialect === 'mysql') return '`' + name.replaceAll('`', '``') + '`';
  if (dialect === 'sqlserver') return '[' + name.replaceAll(']', ']]') + ']';
  return '"' + name.replaceAll('"', '""') + '"';
}

/** Nome di tabella, anche con schema (`vendite.ordini`). */
export function quoteTable(table: string, dialect: Dialect): string {
  const parts = table
    .split('.')
    .map((p) => cut(cleanName(p, 'keep'), dialect))
    .filter((p) => p !== '');
  return (parts.length ? parts : ['data']).map((p) => quoteIdentifier(p, dialect)).join('.');
}

export function quoteString(value: string, dialect: Dialect): string {
  if (dialect === 'mysql') {
    const escaped = value
      .replaceAll('\\', '\\\\')
      .replaceAll("'", "''")
      .replaceAll('\u0000', '\\0')
      .replaceAll('\u001a', '\\Z')
      .replaceAll('\r', '\\r');
    return `'${escaped}'`;
  }
  // il carattere NUL non è ammesso nei testi di PostgreSQL e tronca quelli di SQLite
  const escaped = value.replaceAll('\u0000', '').replaceAll("'", "''");
  if (dialect !== 'sqlserver') return `'${escaped}'`;
  // in T-SQL una barra rovesciata a fine riga unisce le righe e sparisce: si spezza il testo subito dopo la barra
  const parts = escaped.split(/(?<=\\)(?=[\r\n])/);
  const literals = parts.map((p) => `N'${p}'`);
  if (literals.length > 1 && escaped.length > 4000) literals[0] = `CAST(${literals[0]} AS NVARCHAR(MAX))`;
  return literals.join(' + ');
}

/** Un valore del CSV scritto come letterale SQL secondo il tipo della colonna. */
export function literal(value: string, kind: ColumnKind, o: Pick<Options, 'dialect' | 'dates' | 'emptyAsNull'>): string {
  if (value === '') return kind === 'text' && !o.emptyAsNull ? quoteString('', o.dialect) : 'NULL';
  switch (kind) {
    case 'integer':
    case 'bigint':
      return value;
    case 'decimal':
      return value.replace(',', '.');
    case 'boolean': {
      const yes = value.toLowerCase() === 'true';
      if (o.dialect === 'sqlite' || o.dialect === 'sqlserver') return yes ? '1' : '0';
      return yes ? 'TRUE' : 'FALSE';
    }
    case 'date':
      return `'${parseDate(value, o.dates)}'`;
    case 'datetime':
      return `'${parseDateTime(value) ?? `${parseDate(value, o.dates)} 00:00:00`}'`;
    case 'text':
      return quoteString(value, o.dialect);
  }
}

// ---- Script completo ----

export function buildSql(data: CsvData, o: Options): Result {
  const { rows } = data;
  if (rows.length === 0) throw new CsvSqlError('empty');
  const body = o.header ? rows.slice(1) : rows;
  if (body.length > MAX_ROWS) throw new CsvSqlError('rows');
  let width = 0;
  for (const r of rows) width = Math.max(width, r.length);
  if (width > MAX_COLUMNS) throw new CsvSqlError('columns');
  const expected = rows[0].length;
  const ragged = body.filter((r) => r.length !== expected).length;

  const names = columnNames(
    Array.from({ length: width }, (_, i) => (o.header ? (rows[0][i] ?? '') : '')),
    o.dialect,
    o.names,
  );
  const analyses = names.map((_, i) => {
    const a = analyzeColumn(
      body.map((r) => r[i] ?? ''),
      { infer: o.infer, dates: o.dates, commaAllowed: data.delimiter !== ',' },
    );
    // SQLite conserva i decimali come virgola mobile: oltre 15 cifre si tiene il testo per non perderne
    if (o.dialect === 'sqlite' && a.kind === 'decimal' && a.precision > 15) a.kind = 'text';
    return a;
  });
  const columns: Column[] = names.map((name, i) => ({ name, kind: analyses[i].kind, sqlType: sqlType(analyses[i], o.dialect, width), nulls: analyses[i].nulls }));

  const table = quoteTable(o.table, o.dialect);
  const quoted = names.map((n) => quoteIdentifier(n, o.dialect));
  const statements: string[] = [];
  if (o.create) statements.push(`CREATE TABLE ${table} (\n${columns.map((c, i) => `  ${quoted[i]} ${c.sqlType}`).join(',\n')}\n);`);
  const batch = Math.min(MAX_BATCH, Math.max(1, Math.floor(o.batch) || 1));
  const head = `INSERT INTO ${table} (${quoted.join(', ')}) VALUES`;
  for (let start = 0; start < body.length; start += batch) {
    const tuples = body.slice(start, start + batch).map((r) => `  (${columns.map((c, i) => literal(r[i] ?? '', c.kind, o)).join(', ')})`);
    statements.push(`${head}\n${tuples.join(',\n')};`);
  }
  return { sql: statements.length ? statements.join('\n\n') + '\n' : '', columns, rows: body.length, ragged };
}

/** Nome del file scaricato, ricavato dal nome della tabella. */
export function sqlFileName(table: string): string {
  return `${snakeCase(table) || 'data'}.sql`;
}
