// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Lettura di CREATE TABLE / ALTER TABLE / CREATE UNIQUE INDEX e disegno del diagramma ER. Logica pura.
import { escapeXml } from '../chart-maker/chart-maker';

export const LIMITS = { text: 200_000, tables: 100, columns: 1500, notes: 200 } as const;

export interface Column {
  name: string;
  type: string;
  notNull: boolean;
}
export interface ForeignKey {
  columns: string[];
  refTable: string;
  refColumns: string[];
  line: number;
}
export interface Table {
  key: string;
  name: string;
  columns: Column[];
  primary: string[];
  uniques: string[][];
  line: number;
  foreign: ForeignKey[];
}
export interface Relation {
  from: string;
  to: string;
  columns: string[];
  refColumns: string[];
  /** Lato della tabella referenziata. */
  parent: '1' | '0..1';
  /** Lato della tabella con la chiave esterna. */
  child: '0..1' | '0..N';
}
export type NoteCode =
  | 'statement' | 'part' | 'check' | 'index' | 'open' | 'duplicate' | 'noTable' | 'noColumn' | 'noKey' | 'limit';
export interface Note {
  code: NoteCode;
  line: number;
  text: string;
}
export interface Schema {
  tables: Table[];
  relations: Relation[];
  notes: Note[];
}

type Kind = 'word' | 'id' | 'str' | 'num' | 'punct';
interface Tok {
  k: Kind;
  v: string;
  line: number;
  start: number;
  end: number;
  /** Primo simbolo della sua riga. */
  first: boolean;
}

export function tokenize(sql: string, notes: Note[] = []): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let line = 1;
  let lastLine = 0;
  const skipTo = (end: number): void => {
    for (let j = i; j < end; j++) if (sql[j] === '\n') line++;
    i = end;
  };
  const push = (k: Kind, v: string, end: number): void => {
    out.push({ k, v, line, start: i, end, first: line !== lastLine });
    lastLine = line;
    skipTo(end);
  };
  const quoted = (close: string, k: Kind, backslash: boolean): void => {
    let j = i + 1;
    let value = '';
    while (j < sql.length) {
      const c = sql[j];
      if (backslash && c === '\\') {
        value += sql[j + 1] ?? '';
        j += 2;
      } else if (c === close) {
        if (sql[j + 1] !== close) return push(k, value, j + 1);
        value += c;
        j += 2;
      } else {
        value += c;
        j++;
      }
    }
    notes.push({ code: 'open', line, text: sql.slice(i, i + 60) });
    skipTo(sql.length);
  };
  const word = /[\p{L}\p{N}_$@#]+/uy;
  while (i < sql.length) {
    const c = sql[i];
    if (/\s/.test(c)) skipTo(i + 1);
    else if (sql.startsWith('--', i) || (c === '#' && (i === 0 || /\s/.test(sql[i - 1])))) {
      const nl = sql.indexOf('\n', i);
      skipTo(nl < 0 ? sql.length : nl);
    } else if (sql.startsWith('/*', i)) {
      const end = sql.indexOf('*/', i + 2);
      if (end < 0) notes.push({ code: 'open', line, text: sql.slice(i, i + 60) });
      skipTo(end < 0 ? sql.length : end + 2);
    } else if (c === "'") quoted("'", 'str', true);
    else if (c === '"') quoted('"', 'id', false);
    else if (c === '`') quoted('`', 'id', false);
    // «[nome]» di SQL Server; «[]» e «[3]» dopo un tipo sono invece array di PostgreSQL
    else if (c === '[' && /[^\]\d'\s]/.test(sql[i + 1] ?? ']')) quoted(']', 'id', false);
    else if (c === '$' && /^\$([A-Za-z_]\w*)?\$/.test(sql.slice(i, i + 80))) {
      const tag = /^\$([A-Za-z_]\w*)?\$/.exec(sql.slice(i, i + 80))![0];
      const end = sql.indexOf(tag, i + tag.length);
      if (end < 0) notes.push({ code: 'open', line, text: sql.slice(i, i + 60) });
      push('str', '', end < 0 ? sql.length : end + tag.length);
    } else {
      word.lastIndex = i;
      const m = word.exec(sql);
      if (m) push(/^\d+$/.test(m[0]) ? 'num' : 'word', m[0], i + m[0].length);
      else push('punct', c, i + 1);
    }
  }
  return out;
}

const is = (t: Tok | undefined, word: string): boolean => t?.k === 'word' && t.v.toLowerCase() === word;
const punct = (t: Tok | undefined, c: string): boolean => t?.k === 'punct' && t.v === c;

/** Istruzioni separate da «;», da GO di SQL Server o da un nuovo CREATE / ALTER TABLE a inizio riga. */
function statements(tokens: Tok[]): Tok[][] {
  const out: Tok[][] = [];
  let current: Tok[] = [];
  let depth = 0;
  const flush = (): void => {
    if (current.length) out.push(current);
    current = [];
    depth = 0;
  };
  tokens.forEach((t, i) => {
    if (depth === 0) {
      if (punct(t, ';')) return flush();
      if (t.first && is(t, 'go') && (tokens[i + 1]?.first ?? true)) return flush();
    }
    // vale anche con una parentesi rimasta aperta: l'errore di una tabella non inghiotte le successive
    if (t.first && ((is(t, 'create') && (is(tokens[i + 1], 'table') || is(tokens[i + 1], 'unique'))) || (is(t, 'alter') && is(tokens[i + 1], 'table')))) flush();
    if (punct(t, '(')) depth++;
    else if (punct(t, ')')) depth--;
    current.push(t);
  });
  flush();
  return out;
}

class Cursor {
  i = 0;
  constructor(readonly t: Tok[]) {}
  get done(): boolean {
    return this.i >= this.t.length;
  }
  peek(offset = 0): Tok | undefined {
    return this.t[this.i + offset];
  }
  /** Consuma la sequenza di parole chiave, solo se c'è tutta. */
  eat(...words: string[]): boolean {
    if (!words.every((w, j) => is(this.t[this.i + j], w))) return false;
    this.i += words.length;
    return true;
  }
  /** Nome anche qualificato (schema.tabella) e fra virgolette. */
  name(): string[] {
    const parts: string[] = [];
    for (;;) {
      const t = this.peek();
      if (!t || t.k === 'punct' || t.k === 'num') return parts;
      parts.push(t.v);
      this.i++;
      if (!punct(this.peek(), '.')) return parts;
      this.i++;
    }
  }
  /** Contenuto della parentesi che comincia qui; null se non c'è o non si chiude. */
  group(): Tok[] | null {
    if (!punct(this.peek(), '(')) return null;
    let depth = 0;
    for (let j = this.i; j < this.t.length; j++) {
      if (punct(this.t[j], '(')) depth++;
      else if (punct(this.t[j], ')') && --depth === 0) {
        const inner = this.t.slice(this.i + 1, j);
        this.i = j + 1;
        return inner;
      }
    }
    return null;
  }
}

function splitTop(tokens: Tok[]): Tok[][] {
  const out: Tok[][] = [[]];
  let depth = 0;
  for (const t of tokens) {
    if (punct(t, '(')) depth++;
    else if (punct(t, ')')) depth--;
    if (depth === 0 && punct(t, ',')) out.push([]);
    else out[out.length - 1].push(t);
  }
  return out.filter((p) => p.length);
}

const DEFAULT_SCHEMAS = new Set(['public', 'dbo', 'main']);
function qualified(parts: string[]): { key: string; name: string } {
  const list = parts.length > 1 && DEFAULT_SCHEMAS.has(parts[parts.length - 2].toLowerCase()) ? parts.slice(-1) : parts.slice(-2);
  return { key: list.join('.').toLowerCase(), name: list.join('.') };
}

/** Elenco di colonne fra parentesi (con ASC/DESC o prefisso di MySQL); null se contiene espressioni. */
function columnList(c: Cursor): string[] | null {
  const inner = c.group();
  if (!inner) return null;
  const names: string[] = [];
  for (const part of splitTop(inner)) {
    const first = part[0];
    if (first.k === 'punct' || first.k === 'num' || first.k === 'str') return null;
    if (punct(part[1], '(') && part[2]?.k !== 'num') return null;
    names.push(first.v);
  }
  return names.length ? names : null;
}

const TYPE_END = new Set([
  'constraint', 'not', 'null', 'primary', 'unique', 'references', 'default', 'check', 'collate', 'auto_increment', 'autoincrement',
  'identity', 'generated', 'comment', 'on', 'as', 'key', 'deferrable', 'initially', 'sparse', 'rowguidcol',
]);

export function parseSchema(sql: string): Schema {
  const notes: Note[] = [];
  const source = sql.slice(0, LIMITS.text);
  const tables = new Map<string, Table>();
  let columnCount = 0;
  const excerpt = (tokens: Tok[]): string => {
    const s = source.slice(tokens[0].start, tokens[tokens.length - 1].end).replace(/\s+/g, ' ');
    return s.length > 80 ? s.slice(0, 79) + '…' : s;
  };
  const note = (code: NoteCode, tokens: Tok[]): void => {
    notes.push({ code, line: tokens[0].line, text: excerpt(tokens) });
  };

  const references = (c: Cursor, table: Table, columns: string[], line: number): boolean => {
    const ref = c.name();
    if (!ref.length) return false;
    const refColumns = punct(c.peek(), '(') ? columnList(c) : [];
    if (!refColumns) return false;
    table.foreign.push({ columns, refTable: qualified(ref).key, refColumns, line });
    return true;
  };

  /** Opzioni che possono seguire un vincolo e non cambiano il disegno. */
  const trailing = (c: Cursor): void => {
    for (;;) {
      if (c.eat('on', 'delete') || c.eat('on', 'update')) {
        if (!(c.eat('set', 'null') || c.eat('set', 'default') || c.eat('no', 'action'))) c.i++;
      } else if (c.eat('on', 'conflict') || c.eat('match')) c.i++;
      else if (c.eat('not', 'deferrable') || c.eat('deferrable') || c.eat('initially', 'deferred') || c.eat('initially', 'immediate')) continue;
      else if (c.eat('not', 'valid') || c.eat('not', 'for', 'replication') || c.eat('clustered') || c.eat('nonclustered')) continue;
      else if (c.eat('using') || c.eat('comment') || c.eat('on')) c.name(); // indice e filegroup
      else if (c.eat('with')) c.group();
      else return;
    }
  };

  /** Vincolo di tabella. Restituisce false se l'elemento non è un vincolo. */
  const constraint = (table: Table, tokens: Tok[]): boolean => {
    const c = new Cursor(tokens);
    if (c.eat('constraint') && !['primary', 'foreign', 'unique', 'check', 'default'].some((w) => is(c.peek(), w))) c.name();
    const named = c.i > 0;
    const finish = (ok: boolean): true => {
      if (ok) trailing(c);
      if (!ok || !c.done) {
        // dopo un vincolo letto restano solo opzioni di indice: si segnalano comunque
        note('part', ok ? tokens.slice(c.i) : tokens);
      }
      return true;
    };
    if (c.eat('primary', 'key')) {
      trailing(c);
      if (c.eat('using')) c.i++;
      const cols = columnList(c);
      if (cols) table.primary = cols;
      return finish(!!cols);
    }
    if (c.eat('foreign', 'key')) {
      if (!punct(c.peek(), '(')) c.name();
      const cols = columnList(c);
      return finish(!!cols && c.eat('references') && references(c, table, cols, tokens[0].line));
    }
    if (is(c.peek(), 'unique')) {
      c.i++;
      if (!c.eat('key')) c.eat('index');
      trailing(c);
      if (!punct(c.peek(), '(')) c.name();
      trailing(c);
      const cols = columnList(c);
      if (cols) table.uniques.push(cols);
      return finish(!!cols);
    }
    if (is(c.peek(), 'check') || is(c.peek(), 'exclude')) {
      note('check', tokens);
      return true;
    }
    if (['key', 'index', 'fulltext', 'spatial'].some((w) => is(c.peek(), w))) {
      // «KEY nome (colonne)» è un indice; «key varchar(10)» è una colonna che si chiama key
      let j = 1;
      while (j < 4 && c.peek(j) && !punct(c.peek(j), '(')) j++;
      if (punct(c.peek(j), '(') && c.peek(j + 1)?.k !== 'num') {
        note('index', tokens);
        return true;
      }
    }
    if (is(c.peek(), 'like') || (is(c.peek(), 'period') && is(c.peek(1), 'for')) || named) {
      note('part', tokens);
      return true;
    }
    return false;
  };

  const column = (table: Table, tokens: Tok[]): void => {
    const c = new Cursor(tokens);
    const head = c.peek()!;
    if (head.k === 'punct' || head.k === 'num') return note('part', tokens);
    c.i++;
    let type = '';
    let previous: Tok | undefined;
    while (!c.done) {
      const t = c.peek()!;
      if (t.k === 'word' && TYPE_END.has(t.v.toLowerCase())) break;
      if (is(t, 'character') && is(c.peek(1), 'set')) break;
      const glue = !previous || t.k === 'punct' || punct(previous, '(') || punct(previous, '.') || punct(previous, ',') || punct(previous, '[');
      type += (glue ? '' : ' ') + (t.k === 'str' ? `'${t.v}'` : t.v);
      previous = t;
      c.i++;
    }
    const col: Column = { name: head.v, type, notNull: false };
    if (table.columns.some((o) => o.name.toLowerCase() === col.name.toLowerCase())) return note('duplicate', tokens);
    if (columnCount >= LIMITS.columns) return note('limit', tokens);
    columnCount++;
    table.columns.push(col);

    const unknown: Tok[] = [];
    while (!c.done) {
      if (c.eat('constraint')) c.name();
      else if (c.eat('not', 'null')) col.notNull = true;
      else if (c.eat('null')) continue;
      else if (c.eat('primary', 'key')) {
        table.primary.push(col.name);
        if (!c.eat('asc')) c.eat('desc');
      } else if (c.eat('unique')) {
        c.eat('key');
        table.uniques.push([col.name]);
      } else if (c.eat('key')) table.primary.push(col.name); // MySQL: «KEY» da solo su una colonna vale PRIMARY KEY
      else if (c.eat('references')) {
        if (!references(c, table, [col.name], head.line)) unknown.push(...tokens.slice(c.i));
        trailing(c);
      } else if (c.eat('default')) {
        if (!c.group()) c.i++;
        // il resto dell'espressione: chiamata, cast (::tipo), operatori
        while (!c.done && !(c.peek()!.k === 'word' && TYPE_END.has(c.peek()!.v.toLowerCase()) && !punct(c.peek(-1), ':'))) {
          if (!c.group()) c.i++;
        }
      } else if (c.eat('check') || c.eat('as')) c.group();
      else if (c.eat('collate') || c.eat('character', 'set') || c.eat('comment')) c.name();
      else if (c.eat('auto_increment') || c.eat('autoincrement') || c.eat('sparse') || c.eat('rowguidcol') || c.eat('stored') || c.eat('virtual') || c.eat('persisted')) continue;
      else if (c.eat('identity')) c.group();
      else if (c.eat('generated')) {
        if (!c.eat('always')) c.eat('by', 'default');
        c.eat('on', 'null');
        c.eat('as');
        c.eat('identity');
        c.group();
      } else if (c.eat('on', 'update', 'current_timestamp')) c.group();
      else {
        const before = c.i;
        trailing(c);
        if (c.i === before) unknown.push(tokens[c.i++]);
      }
    }
    if (unknown.length) note('part', unknown);
  };

  const element = (table: Table, tokens: Tok[]): void => {
    if (!constraint(table, tokens)) column(table, tokens);
  };

  const later: (() => void)[] = [];
  for (const tokens of statements(tokenize(source, notes))) {
    const c = new Cursor(tokens);
    if (c.eat('create')) {
      c.eat('or', 'replace');
      while (['global', 'local', 'temp', 'temporary', 'unlogged'].some((w) => c.eat(w)));
      if (c.eat('table')) {
        c.eat('if', 'not', 'exists');
        const { key, name } = qualified(c.name());
        const body = c.group();
        if (!key || !body) note('statement', tokens);
        else if (tables.has(key)) note('duplicate', tokens);
        else if (tables.size >= LIMITS.tables) note('limit', tokens);
        else {
          const table: Table = { key, name, columns: [], primary: [], uniques: [], foreign: [], line: tokens[0].line };
          tables.set(key, table);
          for (const part of splitTop(body)) element(table, part);
        }
        continue;
      }
      if (c.eat('unique')) {
        while (c.eat('clustered') || c.eat('nonclustered'));
        if (c.eat('index')) {
          c.eat('concurrently');
          c.eat('if', 'not', 'exists');
          if (!is(c.peek(), 'on')) c.name();
          const target = c.eat('on') ? (c.eat('only'), qualified(c.name()).key) : '';
          if (c.eat('using')) c.i++;
          const cols = columnList(c);
          // un indice parziale non garantisce l'unicità su tutte le righe
          if (target && cols && !tokens.slice(c.i).some((t) => is(t, 'where'))) {
            later.push(() => {
              const table = tables.get(target);
              if (table) table.uniques.push(cols);
              else note('noTable', tokens);
            });
            continue;
          }
        }
      }
      note('statement', tokens);
    } else if (c.eat('alter', 'table')) {
      c.eat('if', 'exists');
      c.eat('only');
      const { key } = qualified(c.name());
      const rest = tokens.slice(c.i);
      later.push(() => {
        const table = tables.get(key);
        if (!table) return note('noTable', tokens);
        let adding = false;
        for (const part of splitTop(rest)) {
          const a = new Cursor(part);
          if (!a.eat('with', 'check')) a.eat('with', 'nocheck');
          if (a.eat('add')) {
            const isColumn = a.eat('column');
            a.eat('if', 'not', 'exists');
            const group = a.group();
            if (group) splitTop(group).forEach((p) => element(table, p));
            else if (a.done) note('part', part);
            else if (isColumn) column(table, part.slice(a.i));
            else element(table, part.slice(a.i));
            adding = true;
          } else if (adding && part.length > 1 && !['drop', 'alter', 'modify', 'change', 'rename', 'owner', 'set', 'enable', 'disable', 'check', 'nocheck'].some((w) => is(part[0], w))) {
            element(table, part); // SQL Server: ADD col1 int, col2 int
          } else {
            adding = false;
            note('part', part);
          }
        }
      });
    } else note('statement', tokens);
  }
  later.forEach((apply) => apply());

  const relations = link(tables, notes);
  return { tables: [...tables.values()], relations, notes: notes.sort((a, b) => a.line - b.line).slice(0, LIMITS.notes) };
}

/** Riporta i nomi citati nei vincoli a quelli delle colonne e ricava le relazioni. */
function link(tables: Map<string, Table>, notes: Note[]): Relation[] {
  const find = (table: Table, name: string): Column | undefined => table.columns.find((c) => c.name.toLowerCase() === name.toLowerCase());
  const resolve = (table: Table, names: string[], line: number): string[] | null => {
    const out: string[] = [];
    for (const n of names) {
      const col = find(table, n);
      if (!col) {
        notes.push({ code: 'noColumn', line, text: `${table.name}.${n}` });
        return null;
      }
      out.push(col.name);
    }
    return out;
  };
  for (const t of tables.values()) {
    t.primary = [...new Set(resolve(t, t.primary, t.line) ?? [])];
    for (const name of t.primary) find(t, name)!.notNull = true;
    t.uniques = t.uniques.map((u) => resolve(t, u, t.line)).filter((u): u is string[] => !!u);
  }
  const relations: Relation[] = [];
  for (const t of tables.values()) {
    const kept: ForeignKey[] = [];
    for (const fk of t.foreign) {
      let target = tables.get(fk.refTable);
      if (!target && !fk.refTable.includes('.')) {
        const same = [...tables.values()].filter((o) => o.key.endsWith('.' + fk.refTable));
        if (same.length === 1) target = same[0];
      }
      const columns = resolve(t, fk.columns, fk.line);
      if (!columns) continue;
      if (!target) {
        notes.push({ code: 'noTable', line: fk.line, text: fk.refTable });
        kept.push({ ...fk, columns });
        continue;
      }
      const refColumns = fk.refColumns.length ? resolve(target, fk.refColumns, fk.line) : target.primary;
      if (!refColumns) continue;
      if (refColumns.length !== columns.length) {
        notes.push({ code: 'noKey', line: fk.line, text: `${t.name} → ${target.name}` });
        continue;
      }
      kept.push({ columns, refTable: target.key, refColumns, line: fk.line });
      const unique = [t.primary, ...t.uniques].some((u) => u.length > 0 && u.every((c) => columns.includes(c)));
      relations.push({
        from: t.key,
        to: target.key,
        columns,
        refColumns,
        parent: columns.every((c) => find(t, c)!.notNull) ? '1' : '0..1',
        child: unique ? '0..1' : '0..N',
      });
    }
    t.foreign = kept;
  }
  return relations;
}

// ---------------------------------------------------------------- disposizione e disegno

export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  key: string;
  width: number;
  height: number;
}

const CHAR = 7.3;
const HEAD = 28;
const ROW = 20;
const FLAGS = 46;
const PAD = 24;
const GAP_X = 90;
const GAP_Y = 30;
const MAX_COLUMN = 1100;

const cut = (s: string, n: number): string => ([...s].length > n ? [...s].slice(0, n - 1).join('') + '…' : s);
const label = (c: Column): [string, string] => [cut(c.name, 36), cut(c.type, 30) + (c.notNull ? '' : '?')];

export function tableSize(t: Table): { width: number; height: number } {
  const rows = t.columns.map((c) => label(c).join('  ').length);
  const chars = Math.max([...cut(t.name, 50)].length, ...rows.map((n) => n + FLAGS / CHAR));
  return { width: Math.ceil(chars * CHAR + 20), height: HEAD + Math.max(1, t.columns.length) * ROW + 6 };
}

/** Disposizione iniziale a colonne: a sinistra le tabelle referenziate, a destra quelle che le referenziano. */
export function autoLayout(schema: Schema): Box[] {
  const parents = new Map(schema.tables.map((t) => [t.key, [] as string[]]));
  for (const r of schema.relations) if (r.from !== r.to) parents.get(r.from)!.push(r.to);
  const level = new Map<string, number>();
  const visit = (key: string, open: Set<string>): number => {
    const known = level.get(key);
    if (known !== undefined) return known;
    open.add(key);
    let value = 0;
    for (const p of parents.get(key)!) if (!open.has(p)) value = Math.max(value, visit(p, open) + 1);
    open.delete(key);
    level.set(key, value);
    return value;
  };
  schema.tables.forEach((t) => visit(t.key, new Set()));
  const boxes = new Map<string, Box>();
  let x = PAD;
  const depth = Math.max(-1, ...level.values());
  for (let l = 0; l <= depth; l++) {
    const wanted = (key: string): number => {
      const ys = parents.get(key)!.map((p) => boxes.get(p)?.y).filter((y): y is number => y !== undefined);
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : Infinity;
    };
    const list = schema.tables.filter((t) => level.get(t.key) === l);
    list.sort((a, b) => wanted(a.key) - wanted(b.key) || 0);
    let y = PAD;
    let widest = 0;
    for (const t of list) {
      const size = tableSize(t);
      if (y > PAD && y + size.height > MAX_COLUMN) {
        x += widest + GAP_X;
        y = PAD;
        widest = 0;
      }
      boxes.set(t.key, { key: t.key, x, y, ...size });
      y += size.height + GAP_Y;
      widest = Math.max(widest, size.width);
    }
    x += widest + GAP_X;
  }
  return schema.tables.map((t) => boxes.get(t.key)!);
}

export function canvasSize(boxes: readonly Box[]): { width: number; height: number } {
  return {
    width: Math.ceil(Math.max(0, ...boxes.map((b) => b.x + b.width)) + PAD + 30),
    height: Math.ceil(Math.max(0, ...boxes.map((b) => b.y + b.height)) + PAD),
  };
}

function relationSvg(r: Relation, schema: Schema, boxes: Map<string, Box>): string {
  const rowY = (key: string, column: string): number => {
    const t = schema.tables.find((o) => o.key === key)!;
    return boxes.get(key)!.y + HEAD + Math.max(0, t.columns.findIndex((c) => c.name === column)) * ROW + ROW / 2 + 3;
  };
  const a = boxes.get(r.from)!;
  const b = boxes.get(r.to)!;
  const y1 = rowY(r.from, r.columns[0]);
  const y2 = rowY(r.to, r.refColumns[0]);
  // lati di uscita: 1 = destro, -1 = sinistro
  let s1 = 1;
  let s2 = 1;
  if (r.from !== r.to && a.x >= b.x + b.width + 20) s1 = -1;
  else if (r.from !== r.to && b.x >= a.x + a.width + 20) s2 = -1;
  const x1 = s1 > 0 ? a.x + a.width : a.x;
  const x2 = s2 > 0 ? b.x + b.width : b.x;
  const bend = s1 === s2 ? 50 : Math.max(30, Math.abs(x2 - x1) / 2);
  const end = (x: number, y: number, side: number, s: string): string =>
    `<circle cx="${x}" cy="${y}" r="3" fill="#333333"/>` +
    `<text x="${x + side * 6}" y="${y - 5}" text-anchor="${side > 0 ? 'start' : 'end'}" font-size="11" stroke="#ffffff" stroke-width="3" paint-order="stroke">${s}</text>`;
  return (
    `<path d="M${x1} ${y1}C${x1 + s1 * bend} ${y1} ${x2 + s2 * bend} ${y2} ${x2} ${y2}" fill="none" stroke="#555555" stroke-width="1.4"/>` +
    end(x1, y1, s1, r.child) +
    end(x2, y2, s2, r.parent)
  );
}

function tableSvg(t: Table, b: Box): string {
  const fk = new Set(t.foreign.flatMap((f) => f.columns));
  const unique = new Set(t.uniques.flat());
  const rows = t.columns
    .map((c, i) => {
      const y = b.y + HEAD + i * ROW + 16;
      const flags = [t.primary.includes(c.name) ? 'PK' : '', fk.has(c.name) ? 'FK' : '', unique.has(c.name) ? 'UQ' : ''].filter(Boolean).slice(0, 2).join(',');
      const [name, type] = label(c);
      return (
        `<text x="${b.x + 8}" y="${y}" font-size="10" font-weight="bold">${flags}</text>` +
        `<text x="${b.x + FLAGS}" y="${y}">${escapeXml(name)}</text>` +
        `<text x="${b.x + b.width - 8}" y="${y}" text-anchor="end" fill="#555555">${escapeXml(type)}</text>`
      );
    })
    .join('');
  return (
    `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="6" fill="#ffffff" stroke="#333333" stroke-width="1.5"/>` +
    `<path d="M${b.x} ${b.y + HEAD}h${b.width}" stroke="#333333"/>` +
    `<text x="${b.x + b.width / 2}" y="${b.y + 19}" text-anchor="middle" font-weight="bold">${escapeXml(cut(t.name, 50))}</text>` +
    rows
  );
}

export function schemaSvg(schema: Schema, list: readonly Box[]): string {
  const boxes = new Map(list.map((b) => [b.key, b]));
  const { width, height } = canvasSize(list);
  const tables = schema.tables.map((t) => tableSvg(t, boxes.get(t.key)!)).join('');
  const relations = schema.relations.map((r) => relationSvg(r, schema, boxes)).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="12" fill="#111111">` +
    `<rect width="${width}" height="${height}" fill="#ffffff"/>${tables}${relations}</svg>`
  );
}
