// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
//
// Conversione tra JSON, TOML, INI, .properties e .env. Parser e serializzatori scritti a mano, senza dipendenze.
// Il modello comune è un valore JSON: i formati piatti (INI, properties, env) producono stringhe, che con l'opzione
// `types` diventano numeri o booleani, e con `nest` le chiavi puntate diventano oggetti annidati.

export type Format = 'json' | 'toml' | 'ini' | 'properties' | 'env';
export const FORMATS: readonly Format[] = ['json', 'toml', 'ini', 'properties', 'env'];
export const FORMAT_LABEL: Record<Format, string> = { json: 'JSON', toml: 'TOML', ini: 'INI', properties: '.properties', env: '.env' };
export const EXTENSIONS: Record<Format, string> = { json: 'json', toml: 'toml', ini: 'ini', properties: 'properties', env: 'env' };

export type Indent = '2' | '4' | 'tab';

export interface Options {
  /** Rientro del JSON in uscita. */
  indent: Indent;
  /** Lettura di INI/properties/env: chiavi con punti (o `__` per .env) e indici `[0]` diventano oggetti e array. */
  nest: boolean;
  /** Lettura di INI/properties/env: «true» e i numeri diventano booleani e numeri. */
  types: boolean;
  /** Scrittura di .properties: caratteri non ASCII come \uXXXX. */
  unicodeEscape: boolean;
  /** Scrittura di .env: nomi in maiuscolo. */
  upperKeys: boolean;
}

export const DEFAULT_OPTIONS: Options = { indent: '2', nest: true, types: true, unicodeEscape: false, upperKeys: false };

export type ErrorCode =
  | 'json' | 'noSeparator' | 'badKey' | 'badSection' | 'unterminatedQuote' | 'junkAfterQuote' | 'badUnicode'
  | 'unexpectedChar' | 'unterminatedString' | 'badEscape' | 'ctrl' | 'dupKey' | 'redefine' | 'conflict'
  | 'badValue' | 'badDate' | 'intRange' | 'expectedNewline' | 'expectedEq' | 'unterminatedArray'
  | 'unterminatedTable' | 'unterminatedInline' | 'tomlNull' | 'rootObject' | 'nonFinite';

/** Errore di lettura o scrittura: `line` è 1-based quando si conosce, `param` il dettaglio (chiave, percorso, carattere). */
export class ConfigError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly line?: number,
    readonly param?: string,
  ) {
    super(code);
  }
}

export interface Warning {
  code: 'null' | 'empty';
  path: string;
}

export type ConvertResult =
  | { ok: true; text: string; warnings: Warning[] }
  | { ok: false; stage: 'parse' | 'write'; code: ErrorCode; line?: number; param?: string };

type Obj = Record<string, unknown>;
const newObj = (): Obj => Object.create(null) as Obj;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Formato dedotto dal nome del file (null se non riconosciuto). */
export function formatFromFileName(name: string): Format | null {
  const n = name.toLowerCase();
  const base = n.slice(n.lastIndexOf('/') + 1);
  if (base === '.env' || base.startsWith('.env.') || base.endsWith('.env')) return 'env';
  if (base.endsWith('.json')) return 'json';
  if (base.endsWith('.toml')) return 'toml';
  if (base.endsWith('.properties')) return 'properties';
  if (base.endsWith('.ini') || base.endsWith('.cfg') || base.endsWith('.conf')) return 'ini';
  return null;
}

const lineAt = (src: string, pos: number): number => {
  let n = 1;
  for (let i = 0; i < pos && i < src.length; i++) if (src.charCodeAt(i) === 10) n++;
  return n;
};
const splitLines = (text: string): string[] => text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);

// ───────────────────────── valori da testo (INI, properties, env) ─────────────────────────

const NUMBER_RE = /^-?(0|[1-9]\d*)(\.\d+)?$/;

/** «true»/«false» e i numeri semplici diventano booleani e numeri; il resto resta testo. */
export function inferScalar(s: string): string | number | boolean {
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  if (NUMBER_RE.test(s)) {
    const n = Number(s);
    // niente perdita di precisione: «0.10» o numeri enormi restano testo
    if (Number.isFinite(n) && String(n) === s) return n;
  }
  return s;
}

interface Entry {
  /** Chiave completa (con la sezione INI già anteposta come segmenti). */
  segments: string[];
  value: string;
  quoted: boolean;
  line: number;
}

/** Spezza una chiave in segmenti: `a.b[0].c` → a, b, 0, c. Se un segmento è vuoto la chiave resta intera. */
function splitPath(key: string, sep: string): string[] {
  const out: string[] = [];
  for (const part of key.split(sep)) {
    const m = /^(.*?)((?:\[\d+\])+)$/.exec(part);
    const name = m ? m[1] : part;
    if (name === '') return [key];
    out.push(name);
    if (m) for (const idx of m[2].matchAll(/\[(\d+)\]/g)) out.push(idx[1]);
  }
  return out;
}

/** Oggetti le cui chiavi sono 0..n-1 diventano array (ricorsivo). */
function arrayify(v: unknown): unknown {
  if (!isObj(v)) return v;
  const keys = Object.keys(v);
  for (const k of keys) v[k] = arrayify(v[k]);
  if (keys.length > 0 && keys.every((k, i) => k === String(i))) return keys.map((k) => v[k]);
  return v;
}

function build(entries: Entry[], opts: Options): Obj {
  const root = newObj();
  for (const e of entries) {
    let t = root;
    const last = e.segments.length - 1;
    for (let i = 0; i < last; i++) {
      const seg = e.segments[i];
      const ex = t[seg];
      if (ex === undefined) {
        const nt = newObj();
        t[seg] = nt;
        t = nt;
      } else if (isObj(ex)) t = ex;
      else throw new ConfigError('conflict', e.line, e.segments.slice(0, i + 1).join('.'));
    }
    const k = e.segments[last];
    if (isObj(t[k])) throw new ConfigError('conflict', e.line, e.segments.join('.'));
    t[k] = opts.types && !e.quoted ? inferScalar(e.value) : e.value;
  }
  return opts.nest ? (arrayify(root) as Obj) : root;
}

const QUOTE_ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\' };

/** Legge un testo tra virgolette che comincia in `from` (la virgoletta). `end` è l'indice dopo la chiusura; null se non si chiude. */
function scanQuoted(s: string, from: number, escapes: boolean): { value: string; end: number } | null {
  const q = s[from];
  let out = '';
  for (let i = from + 1; i < s.length; i++) {
    const c = s[i];
    if (c === q) return { value: out, end: i + 1 };
    if (escapes && c === '\\' && i + 1 < s.length) {
      const n = s[i + 1];
      out += QUOTE_ESCAPES[n] ?? '\\' + n;
      i++;
    } else out += c;
  }
  return null;
}

const COMMENT_TAIL = /^\s*(?:[;#].*)?$/;

// ───────────────────────── .env ─────────────────────────

const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

function parseEnv(text: string, opts: Options): Obj {
  const lines = splitLines(text);
  const entries: Entry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trimStart();
    if (t === '' || t[0] === '#') continue;
    const body = t.replace(/^export\s+/, '');
    const eq = body.indexOf('=');
    if (eq < 0) throw new ConfigError('noSeparator', i + 1);
    const key = body.slice(0, eq).trim();
    if (!ENV_KEY.test(key)) throw new ConfigError('badKey', i + 1, key);
    const rest = body.slice(eq + 1).trimStart();
    const startLine = i + 1;
    let value: string;
    let quoted = false;
    if (rest[0] === '"' || rest[0] === "'" || rest[0] === '`') {
      quoted = true;
      let res = scanQuoted(rest, 0, rest[0] === '"');
      let tail: string;
      if (res) tail = rest.slice(res.end);
      else {
        // valore su più righe: si cerca la chiusura nel resto del file
        const buf = [rest, ...lines.slice(i + 1)].join('\n');
        res = scanQuoted(buf, 0, rest[0] === '"');
        if (!res) throw new ConfigError('unterminatedQuote', startLine);
        i += buf.slice(0, res.end).split('\n').length - 1;
        tail = buf.slice(res.end).split('\n')[0];
      }
      if (!/^\s*(?:#.*)?$/.test(tail)) throw new ConfigError('junkAfterQuote', i + 1);
      value = res.value;
    } else {
      const c = /[ \t]#/.exec(rest);
      value = (c ? rest.slice(0, c.index) : rest).trim();
    }
    entries.push({ segments: opts.nest ? splitPath(key, '__') : [key], value, quoted, line: startLine });
  }
  return build(entries, opts);
}

// ───────────────────────── INI ─────────────────────────

function parseIni(text: string, opts: Options): Obj {
  const lines = splitLines(text);
  const entries: Entry[] = [];
  let section = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '' || line[0] === ';' || line[0] === '#') continue;
    if (line[0] === '[') {
      const m = /^\[([^\]]*)\]\s*(?:[;#].*)?$/.exec(line);
      if (!m || m[1].trim() === '') throw new ConfigError('badSection', i + 1, line);
      section = m[1].trim();
      continue;
    }
    const sep = line.search(/[=:]/);
    if (sep < 0) throw new ConfigError('noSeparator', i + 1);
    const key = line.slice(0, sep).trim();
    if (key === '') throw new ConfigError('badKey', i + 1, '');
    const rest = line.slice(sep + 1).trimStart();
    let value: string;
    let quoted = false;
    if (rest[0] === '"' || rest[0] === "'") {
      const res = scanQuoted(rest, 0, rest[0] === '"');
      if (!res) throw new ConfigError('unterminatedQuote', i + 1);
      if (!COMMENT_TAIL.test(rest.slice(res.end))) throw new ConfigError('junkAfterQuote', i + 1);
      value = res.value;
      quoted = true;
    } else {
      const c = /\s[;#]/.exec(rest);
      value = (c ? rest.slice(0, c.index) : rest).trim();
    }
    const segments = opts.nest ? splitPath(section ? section + '.' + key : key, '.') : section ? [section, key] : [key];
    entries.push({ segments, value, quoted, line: i + 1 });
  }
  return build(entries, opts);
}

// ───────────────────────── .properties ─────────────────────────

const PROP_ESCAPES: Record<string, string> = { t: '\t', n: '\n', r: '\r', f: '\f' };

function unescapeProp(s: string, line: number): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\') {
      out += s[i];
      continue;
    }
    const n = s[i + 1];
    if (n === 'u') {
      const hex = s.slice(i + 2, i + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new ConfigError('badUnicode', line, '\\u' + hex);
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
    } else if (n === undefined) out += '\\';
    else {
      out += PROP_ESCAPES[n] ?? n;
      i++;
    }
  }
  return out;
}

function parseProperties(text: string, opts: Options): Obj {
  const lines = splitLines(text);
  const entries: Entry[] = [];
  for (let i = 0; i < lines.length; i++) {
    let logical = lines[i].replace(/^[ \t\f]+/, '');
    if (logical === '' || logical[0] === '#' || logical[0] === '!') continue;
    const startLine = i + 1;
    // continuazione: numero dispari di backslash a fine riga
    while (/(?:^|[^\\])(?:\\\\)*\\$/.test(logical) && i + 1 < lines.length) {
      i++;
      logical = logical.slice(0, -1) + lines[i].replace(/^[ \t\f]+/, '');
    }
    if (/(?:^|[^\\])(?:\\\\)*\\$/.test(logical)) logical = logical.slice(0, -1);
    // la chiave finisce al primo = : o spazio non preceduto da backslash
    let k = 0;
    while (k < logical.length && !/[=:\s]/.test(logical[k])) k += logical[k] === '\\' ? 2 : 1;
    const rawKey = logical.slice(0, k);
    if (rawKey === '') throw new ConfigError('badKey', startLine, '');
    let v = k;
    while (v < logical.length && /[ \t\f]/.test(logical[v])) v++;
    if (logical[v] === '=' || logical[v] === ':') v++;
    while (v < logical.length && /[ \t\f]/.test(logical[v])) v++;
    const key = unescapeProp(rawKey, startLine);
    entries.push({ segments: opts.nest ? splitPath(key, '.') : [key], value: unescapeProp(logical.slice(v), startLine), quoted: false, line: startLine });
  }
  return build(entries, opts);
}

// ───────────────────────── TOML (lettura) ─────────────────────────

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DEC_INT = /^[+-]?(0|[1-9](_?\d)*)$/;
const PREFIXED_INT = /^0(x[0-9a-fA-F](_?[0-9a-fA-F])*|o[0-7](_?[0-7])*|b[01](_?[01])*)$/;
const FLOAT = /^[+-]?(0|[1-9](_?\d)*)(\.\d(_?\d)*)?([eE][+-]?\d(_?\d)*)?$/;
const DATETIME = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-](\d{2}):(\d{2}))?)?$/;
const LOCAL_TIME = /^(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?$/;
const CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f]/;

class TomlParser {
  private pos = 0;
  private readonly src: string;
  private readonly explicit = new Set<Obj>();
  private readonly sealed = new Set<Obj>();
  private readonly dotted = new Set<Obj>();
  private readonly aot = new Set<unknown[]>();
  readonly root = newObj();

  constructor(text: string) {
    this.src = text.replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  }

  private fail(code: ErrorCode, param?: string, at = this.pos): never {
    throw new ConfigError(code, lineAt(this.src, at), param);
  }
  private peek(): string {
    return this.src[this.pos] ?? '';
  }
  private skipWs(): void {
    while (this.peek() === ' ' || this.peek() === '\t') this.pos++;
  }
  private skipComment(): void {
    const end = this.src.indexOf('\n', this.pos);
    const stop = end < 0 ? this.src.length : end;
    if (CONTROL.test(this.src.slice(this.pos, stop))) this.fail('ctrl');
    this.pos = stop;
  }
  /** Spazi, a capo e commenti. */
  private skipBlank(): void {
    for (;;) {
      const c = this.peek();
      if (c === ' ' || c === '\t' || c === '\n') this.pos++;
      else if (c === '#') this.skipComment();
      else return;
    }
  }
  private endOfLine(): void {
    this.skipWs();
    if (this.peek() === '#') this.skipComment();
    if (this.pos >= this.src.length) return;
    if (this.peek() === '\n') this.pos++;
    else this.fail('expectedNewline');
  }

  parse(): Obj {
    let cur = this.root;
    for (;;) {
      this.skipBlank();
      if (this.pos >= this.src.length) return this.root;
      if (this.peek() === '[') cur = this.header();
      else this.keyValue(cur);
      this.endOfLine();
    }
  }

  private header(): Obj {
    const arr = this.src.startsWith('[[', this.pos);
    this.pos += arr ? 2 : 1;
    const keys = this.key();
    const close = arr ? ']]' : ']';
    if (!this.src.startsWith(close, this.pos)) this.fail('unterminatedTable');
    this.pos += close.length;
    let t = this.root;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      const ex = t[k];
      if (!(k in t)) {
        const nt = newObj();
        t[k] = nt;
        t = nt;
      } else if (Array.isArray(ex) && this.aot.has(ex)) t = ex[ex.length - 1] as Obj;
      else if (isObj(ex) && !this.sealed.has(ex)) t = ex;
      else this.fail('conflict', k);
    }
    const last = keys[keys.length - 1];
    const ex = t[last];
    if (arr) {
      let list: unknown[];
      if (!(last in t)) {
        list = [];
        this.aot.add(list);
        t[last] = list;
      } else if (Array.isArray(ex) && this.aot.has(ex)) list = ex;
      else return this.fail('conflict', last);
      const nt = newObj();
      list.push(nt);
      return nt;
    }
    if (!(last in t)) {
      const nt = newObj();
      this.explicit.add(nt);
      t[last] = nt;
      return nt;
    }
    if (isObj(ex) && !this.explicit.has(ex) && !this.sealed.has(ex) && !this.dotted.has(ex)) {
      this.explicit.add(ex);
      return ex;
    }
    return this.fail('redefine', last);
  }

  private key(): string[] {
    const keys: string[] = [];
    for (;;) {
      this.skipWs();
      const c = this.peek();
      if (c === '"') {
        this.pos++;
        keys.push(this.basicString(false));
      } else if (c === "'") {
        this.pos++;
        keys.push(this.literalString(false));
      } else {
        const re = /[A-Za-z0-9_-]+/y;
        re.lastIndex = this.pos;
        const m = re.exec(this.src);
        if (!m) this.fail('badKey', c === '\n' || c === '' ? undefined : c);
        keys.push(m[0]);
        this.pos += m[0].length;
      }
      this.skipWs();
      if (this.peek() === '.') this.pos++;
      else return keys;
    }
  }

  private keyValue(table: Obj): void {
    const keys = this.key();
    this.skipWs();
    if (this.peek() !== '=') this.fail('expectedEq');
    this.pos++;
    this.skipWs();
    const value = this.value();
    let t = table;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      const ex = t[k];
      if (!(k in t)) {
        const nt = newObj();
        this.dotted.add(nt);
        t[k] = nt;
        t = nt;
      } else if (isObj(ex) && !this.sealed.has(ex) && !this.explicit.has(ex)) t = ex;
      else this.fail('dupKey', k);
    }
    const last = keys[keys.length - 1];
    if (last in t) this.fail('dupKey', last);
    t[last] = value;
  }

  private value(): unknown {
    const c = this.peek();
    if (c === '"') {
      if (this.src.startsWith('"""', this.pos)) {
        this.pos += 3;
        if (this.peek() === '\n') this.pos++;
        return this.basicString(true);
      }
      this.pos++;
      return this.basicString(false);
    }
    if (c === "'") {
      if (this.src.startsWith("'''", this.pos)) {
        this.pos += 3;
        if (this.peek() === '\n') this.pos++;
        return this.literalString(true);
      }
      this.pos++;
      return this.literalString(false);
    }
    if (c === '[') return this.array();
    if (c === '{') return this.inlineTable();
    return this.scalar();
  }

  /** Dopo la virgoletta di apertura; in multilinea gestisce fino a due virgolette prima della chiusura. */
  private basicString(multi: boolean): string {
    const start = this.pos;
    let out = '';
    for (;;) {
      if (this.pos >= this.src.length) this.fail('unterminatedString', undefined, start);
      const c = this.src[this.pos];
      if (c === '"') {
        if (!multi) {
          this.pos++;
          return out;
        }
        const run = /^"+/.exec(this.src.slice(this.pos, this.pos + 8))![0].length;
        if (run < 3) {
          out += '"'.repeat(run);
          this.pos += run;
          continue;
        }
        if (run > 5) this.fail('unterminatedString', undefined, start);
        out += '"'.repeat(run - 3);
        this.pos += run;
        return out;
      }
      if (c === '\\') {
        out += this.escape(multi);
        continue;
      }
      if (c === '\n') {
        if (!multi) this.fail('unterminatedString', undefined, start);
      } else if (CONTROL.test(c)) this.fail('ctrl');
      out += c;
      this.pos++;
    }
  }

  private escape(multi: boolean): string {
    const at = this.pos;
    if (multi) {
      // backslash a fine riga: elimina a capo e spazi seguenti
      const m = /^\\[ \t]*\n[ \t\n]*/.exec(this.src.slice(this.pos, this.pos + 4096));
      if (m) {
        this.pos += m[0].length;
        return '';
      }
    }
    const n = this.src[this.pos + 1];
    const simple: Record<string, string> = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\' };
    if (n !== undefined && n in simple) {
      this.pos += 2;
      return simple[n];
    }
    if (n === 'u' || n === 'U') {
      const len = n === 'u' ? 4 : 8;
      const hex = this.src.slice(this.pos + 2, this.pos + 2 + len);
      const cp = parseInt(hex, 16);
      if (!new RegExp(`^[0-9a-fA-F]{${len}}$`).test(hex) || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        this.fail('badEscape', '\\' + n + hex, at);
      }
      this.pos += 2 + len;
      return String.fromCodePoint(cp);
    }
    return this.fail('badEscape', '\\' + (n ?? ''), at);
  }

  private literalString(multi: boolean): string {
    const start = this.pos;
    let out = '';
    for (;;) {
      if (this.pos >= this.src.length) this.fail('unterminatedString', undefined, start);
      const c = this.src[this.pos];
      if (c === "'") {
        if (!multi) {
          this.pos++;
          return out;
        }
        const run = /^'+/.exec(this.src.slice(this.pos, this.pos + 8))![0].length;
        if (run < 3) {
          out += "'".repeat(run);
          this.pos += run;
          continue;
        }
        if (run > 5) this.fail('unterminatedString', undefined, start);
        out += "'".repeat(run - 3);
        this.pos += run;
        return out;
      }
      if (c === '\n') {
        if (!multi) this.fail('unterminatedString', undefined, start);
      } else if (CONTROL.test(c)) this.fail('ctrl');
      out += c;
      this.pos++;
    }
  }

  private array(): unknown[] {
    this.pos++;
    const arr: unknown[] = [];
    for (;;) {
      this.skipBlank();
      if (this.peek() === ']') {
        this.pos++;
        return arr;
      }
      if (this.pos >= this.src.length) this.fail('unterminatedArray');
      arr.push(this.value());
      this.skipBlank();
      const c = this.peek();
      if (c === ',') this.pos++;
      else if (c === ']') {
        this.pos++;
        return arr;
      } else if (c === '') this.fail('unterminatedArray');
      else this.fail('unexpectedChar', c);
    }
  }

  private inlineTable(): Obj {
    this.pos++;
    const t = newObj();
    this.skipWs();
    if (this.peek() === '}') {
      this.pos++;
      this.sealed.add(t);
      return t;
    }
    for (;;) {
      this.skipWs();
      if (this.peek() === '\n' || this.peek() === '') this.fail('unterminatedInline');
      const keys = this.key();
      this.skipWs();
      if (this.peek() !== '=') this.fail('expectedEq');
      this.pos++;
      this.skipWs();
      const v = this.value();
      let cur = t;
      for (let i = 0; i < keys.length - 1; i++) {
        const k = keys[i];
        const ex = cur[k];
        if (!(k in cur)) {
          const nt = newObj();
          this.dotted.add(nt);
          cur[k] = nt;
          cur = nt;
        } else if (isObj(ex) && !this.sealed.has(ex)) cur = ex;
        else this.fail('dupKey', k);
      }
      const last = keys[keys.length - 1];
      if (last in cur) this.fail('dupKey', last);
      cur[last] = v;
      this.skipWs();
      const c = this.peek();
      if (c === ',') this.pos++;
      else if (c === '}') {
        this.pos++;
        this.sealed.add(t);
        return t;
      } else if (c === '' || c === '\n') this.fail('unterminatedInline');
      else this.fail('unexpectedChar', c);
    }
  }

  private scalar(): unknown {
    const start = this.pos;
    const stop = /[\s,\]}#]/;
    let end = start;
    while (end < this.src.length && !stop.test(this.src[end])) end++;
    // data e ora separate da uno spazio
    if (/^\d{4}-\d\d-\d\d$/.test(this.src.slice(start, end)) && this.src[end] === ' ' && /^\d\d:\d\d/.test(this.src.slice(end + 1, end + 6))) {
      end++;
      while (end < this.src.length && !stop.test(this.src[end])) end++;
    }
    const tok = this.src.slice(start, end);
    if (tok === '') return this.fail('badValue');
    this.pos = end;
    if (tok === 'true') return true;
    if (tok === 'false') return false;
    if (/^\d{4}-|^\d\d:/.test(tok)) return this.dateTime(tok, start);
    if (DEC_INT.test(tok) || /^0[xob]/.test(tok)) {
      if (!DEC_INT.test(tok) && !PREFIXED_INT.test(tok)) return this.fail('badValue', tok, start);
      const n = Number(tok.replace(/_/g, ''));
      if (!Number.isSafeInteger(n)) return this.fail('intRange', tok, start);
      return n;
    }
    if (/^[+-]?inf$/.test(tok)) return tok[0] === '-' ? -Infinity : Infinity;
    if (/^[+-]?nan$/.test(tok)) return NaN;
    if (FLOAT.test(tok)) return Number(tok.replace(/_/g, ''));
    return this.fail('badValue', tok.length > 24 ? tok.slice(0, 24) + '…' : tok, start);
  }

  /** Date e ore TOML: si controllano gli intervalli e si restituisce il testo originale. */
  private dateTime(tok: string, at: number): string {
    const t = LOCAL_TIME.exec(tok);
    if (t) {
      if (+t[1] > 23 || +t[2] > 59 || +t[3] > 60) this.fail('badDate', tok, at);
      return tok;
    }
    const m = DATETIME.exec(tok);
    if (!m) return this.fail('badDate', tok, at);
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const maxDay = mo === 2 && !leap ? 28 : DAYS[mo - 1];
    if (mo < 1 || mo > 12 || d < 1 || d > maxDay) this.fail('badDate', tok, at);
    if (m[4] !== undefined && (+m[4] > 23 || +m[5] > 59 || +m[6] > 60)) this.fail('badDate', tok, at);
    if (m[7] !== undefined && (+m[7] > 23 || +m[8] > 59)) this.fail('badDate', tok, at);
    return tok;
  }
}

// ───────────────────────── JSON (lettura) ─────────────────────────

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\ufeff/, ''));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    let line: number | undefined;
    const lc = /line (\d+) column/.exec(msg);
    const pos = /position (\d+)/.exec(msg);
    if (lc) line = +lc[1];
    else if (pos) line = lineAt(text, +pos[1]);
    throw new ConfigError('json', line, msg);
  }
}

export function parseConfig(format: Format, text: string, opts: Options = DEFAULT_OPTIONS): unknown {
  switch (format) {
    case 'json':
      return parseJson(text);
    case 'toml':
      return new TomlParser(text).parse();
    case 'ini':
      return parseIni(text, opts);
    case 'properties':
      return parseProperties(text, opts);
    case 'env':
      return parseEnv(text, opts);
  }
}

// ───────────────────────── scrittura ─────────────────────────

const joinPath = (prefix: string, key: string): string => (prefix ? prefix + '.' + key : key);

function checkFinite(v: unknown, path: string): void {
  if (typeof v === 'number' && !Number.isFinite(v)) throw new ConfigError('nonFinite', undefined, path);
  if (Array.isArray(v)) v.forEach((x, i) => checkFinite(x, `${path}[${i}]`));
  else if (isObj(v)) for (const k of Object.keys(v)) checkFinite(v[k], joinPath(path, k));
}

function writeJson(value: unknown, indent: Indent): string {
  checkFinite(value, '');
  return JSON.stringify(value, null, indent === 'tab' ? '\t' : Number(indent)) + '\n';
}

// TOML

function tomlString(s: string): string {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\b') out += '\\b';
    else if (ch === '\f') out += '\\f';
    else if (c < 0x20 || c === 0x7f) out += '\\u' + c.toString(16).padStart(4, '0');
    else out += ch;
  }
  return out + '"';
}
const tomlKey = (k: string): string => (/^[A-Za-z0-9_-]+$/.test(k) ? k : tomlString(k));

function tomlInline(v: unknown, path: string): string {
  if (v === null || v === undefined) throw new ConfigError('tomlNull', undefined, path);
  if (typeof v === 'string') return tomlString(v);
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return 'nan';
    if (!Number.isFinite(v)) return v < 0 ? '-inf' : 'inf';
    return Object.is(v, -0) ? '0' : String(v);
  }
  if (Array.isArray(v)) return '[' + v.map((x, i) => tomlInline(x, `${path}[${i}]`)).join(', ') + ']';
  const keys = Object.keys(v as Obj);
  if (keys.length === 0) return '{}';
  return '{ ' + keys.map((k) => `${tomlKey(k)} = ${tomlInline((v as Obj)[k], joinPath(path, k))}`).join(', ') + ' }';
}

function emitToml(obj: Obj, path: string[], kind: 'root' | 'table' | 'aot', out: string[]): void {
  const label = path.map(tomlKey).join('.');
  const plain = path.join('.');
  if (kind !== 'root') {
    if (out.length > 0) out.push('');
    out.push(kind === 'aot' ? `[[${label}]]` : `[${label}]`);
  }
  const subs: [string, Obj][] = [];
  const tables: [string, Obj[]][] = [];
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (isObj(v)) subs.push([k, v]);
    else if (Array.isArray(v) && v.length > 0 && v.every(isObj)) tables.push([k, v as Obj[]]);
    else out.push(`${tomlKey(k)} = ${tomlInline(v, joinPath(plain, k))}`);
  }
  for (const [k, v] of subs) emitToml(v, [...path, k], 'table', out);
  for (const [k, list] of tables) for (const el of list) emitToml(el, [...path, k], 'aot', out);
}

function writeToml(value: unknown): string {
  if (!isObj(value)) throw new ConfigError('rootObject');
  const out: string[] = [];
  emitToml(value, [], 'root', out);
  return out.length ? out.join('\n') + '\n' : '';
}

// formati piatti

interface Leaf {
  key: string;
  text: string;
  isString: boolean;
}

/** Appiattisce un valore in coppie chiave/testo. Array: `k[0]` (o `k<sep>0` senza parentesi); null e contenitori vuoti diventano vuoti con un avviso. */
function flattenValue(key: string, v: unknown, sep: string, bracket: boolean, out: Leaf[], warnings: Warning[]): void {
  if (v === null || v === undefined) {
    warnings.push({ code: 'null', path: key });
    out.push({ key, text: '', isString: false });
  } else if (Array.isArray(v)) {
    if (v.length === 0) {
      warnings.push({ code: 'empty', path: key });
      out.push({ key, text: '', isString: false });
    }
    v.forEach((x, i) => flattenValue(bracket ? `${key}[${i}]` : key + sep + i, x, sep, bracket, out, warnings));
  } else if (isObj(v)) {
    const keys = Object.keys(v);
    if (keys.length === 0) {
      warnings.push({ code: 'empty', path: key });
      out.push({ key, text: '', isString: false });
    }
    for (const k of keys) flattenValue(key + sep + k, v[k], sep, bracket, out, warnings);
  } else {
    out.push({ key, text: String(v), isString: typeof v === 'string' });
  }
}

const needsQuote = (leaf: Leaf, opts: Options): boolean => leaf.isString && opts.types && inferScalar(leaf.text) !== leaf.text;
const quoteDouble = (s: string): string =>
  '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + '"';

function writeEnv(value: unknown, opts: Options, warnings: Warning[]): string {
  if (!isObj(value)) throw new ConfigError('rootObject');
  const leaves: Leaf[] = [];
  for (const k of Object.keys(value)) flattenValue(k, value[k], '__', false, leaves, warnings);
  return leaves
    .map((l) => {
      const key = opts.upperKeys ? l.key.toUpperCase() : l.key;
      if (!ENV_KEY.test(key)) throw new ConfigError('badKey', undefined, key);
      const bare = /^[A-Za-z0-9_.\/:@%+,=~^*-]+$/.test(l.text) && !needsQuote(l, opts);
      // con $ o ` gli apici singoli evitano che dotenv, Docker Compose o la shell li interpretino
      const single = /[$`]/.test(l.text) && !/['\n\r]/.test(l.text);
      return `${key}=${l.text === '' ? '' : bare ? l.text : single ? `'${l.text}'` : quoteDouble(l.text)}`;
    })
    .join('\n')
    .concat(leaves.length ? '\n' : '');
}

function iniValue(l: Leaf, opts: Options): string {
  const t = l.text;
  const risky = t !== t.trim() || /^["';#]/.test(t) || /\s[;#]/.test(t) || /[\n\r]/.test(t) || needsQuote(l, opts);
  return risky ? quoteDouble(t) : t;
}

function writeIni(value: unknown, opts: Options, warnings: Warning[]): string {
  if (!isObj(value)) throw new ConfigError('rootObject');
  const blocks: string[] = [];
  const emit = (path: string[], obj: Obj): void => {
    const leaves: Leaf[] = [];
    const subs: [string, Obj][] = [];
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (isObj(v)) subs.push([k, v]);
      else flattenValue(k, v, '.', true, leaves, warnings);
    }
    const lines = leaves.map((l) => {
      if (l.key !== l.key.trim() || /[=:\n\r]|^[[;#]/.test(l.key)) throw new ConfigError('badKey', undefined, l.key);
      return `${l.key} = ${iniValue(l, opts)}`;
    });
    if (path.length > 0) {
      const name = path.join('.');
      if (/[\]\n\r]/.test(name) || name.trim() !== name) throw new ConfigError('badKey', undefined, name);
      lines.unshift(`[${name}]`);
    }
    if (lines.length > 0) blocks.push(lines.join('\n'));
    for (const [k, v] of subs) emit([...path, k], v);
  };
  emit([], value);
  return blocks.length ? blocks.join('\n\n') + '\n' : '';
}

function propEscape(s: string, isKey: boolean, unicode: boolean): string {
  let out = '';
  let first = true;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const c = s.charCodeAt(i);
    if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\f') out += '\\f';
    else if (ch === ' ' && (isKey || first)) out += '\\ ';
    else if (isKey && (ch === '=' || ch === ':' || (first && (ch === '#' || ch === '!')))) out += '\\' + ch;
    else if (c < 0x20 || c === 0x7f || (unicode && c > 0x7e)) out += '\\u' + c.toString(16).padStart(4, '0');
    else out += ch;
    first = false;
  }
  return out;
}

function writeProperties(value: unknown, opts: Options, warnings: Warning[]): string {
  if (!isObj(value)) throw new ConfigError('rootObject');
  const leaves: Leaf[] = [];
  for (const k of Object.keys(value)) flattenValue(k, value[k], '.', true, leaves, warnings);
  return leaves
    .map((l) => `${propEscape(l.key, true, opts.unicodeEscape)} = ${propEscape(l.text, false, opts.unicodeEscape)}`)
    .join('\n')
    .concat(leaves.length ? '\n' : '');
}

export function writeConfig(format: Format, value: unknown, opts: Options = DEFAULT_OPTIONS, warnings: Warning[] = []): string {
  switch (format) {
    case 'json':
      return writeJson(value, opts.indent);
    case 'toml':
      return writeToml(value);
    case 'ini':
      return writeIni(value, opts, warnings);
    case 'properties':
      return writeProperties(value, opts, warnings);
    case 'env':
      return writeEnv(value, opts, warnings);
  }
}

export function convertConfig(text: string, from: Format, to: Format, opts: Options = DEFAULT_OPTIONS): ConvertResult {
  let value: unknown;
  try {
    value = parseConfig(from, text, opts);
  } catch (e) {
    if (e instanceof ConfigError) return { ok: false, stage: 'parse', code: e.code, line: e.line, param: e.param };
    throw e;
  }
  const warnings: Warning[] = [];
  try {
    return { ok: true, text: writeConfig(to, value, opts, warnings), warnings };
  } catch (e) {
    if (e instanceof ConfigError) return { ok: false, stage: 'write', code: e.code, line: e.line, param: e.param };
    throw e;
  }
}

/** Posizione (indice) dell'inizio di una riga 1-based, per portare il cursore sull'errore. */
export function offsetOfLine(text: string, line: number): number {
  let idx = 0;
  for (let i = 1; i < line; i++) {
    const n = text.indexOf('\n', idx);
    if (n < 0) return text.length;
    idx = n + 1;
  }
  return idx;
}
