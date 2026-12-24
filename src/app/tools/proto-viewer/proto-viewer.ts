// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Lettore di file .proto (proto2 e proto3): analisi, controlli e scheletro JSON. Logica pura. */

export const MAX_INPUT = 1_000_000;
const MAX_DEPTH = 32;
const MAX_ITEMS = 20_000;
const MAX_ISSUES = 200;
const MAX_JSON_DEPTH = 6;
const MAX_JSON_NODES = 2000;
export const MAX_FIELD_NUMBER = 536_870_911;

export type IssueCode =
  | 'syntax' | 'tooBig' | 'tooDeep' | 'tooMany' | 'editions' | 'noSyntax'
  | 'dupNumber' | 'dupName' | 'reservedNumber' | 'reservedName' | 'implNumber' | 'numberRange' | 'extensionRange'
  | 'enumZero' | 'enumEmpty' | 'enumDupValue' | 'enumDupName' | 'dupType'
  | 'requiredProto3' | 'defaultProto3' | 'groupProto3' | 'noLabel' | 'mapKey' | 'oneofLabel' | 'unknownType';

export interface Issue {
  code: IssueCode;
  level: 'error' | 'warning';
  line: number;
  /** Nome della definizione o del campo interessato. */
  name: string;
}

export interface Field {
  name: string;
  number: number;
  type: string;
  label: '' | 'optional' | 'required' | 'repeated';
  keyType: string;
  oneof: string;
  jsonName: string;
  options: string;
  comment: string;
  line: number;
}

export interface Rpc {
  name: string;
  request: string;
  response: string;
  clientStream: boolean;
  serverStream: boolean;
  comment: string;
  line: number;
}

export interface Definition {
  kind: 'message' | 'enum' | 'service' | 'extend';
  /** Nome con i contenitori, senza il package (es. «Outer.Inner»). */
  name: string;
  comment: string;
  line: number;
  fields: Field[];
  values: { name: string; number: number; comment: string; line: number }[];
  rpcs: Rpc[];
  oneofs: string[];
  reserved: { from: number; to: number }[];
  reservedNames: string[];
  extensions: { from: number; to: number }[];
  allowAlias: boolean;
}

export interface ProtoFile {
  syntax: 'proto2' | 'proto3' | 'editions';
  package: string;
  imports: string[];
  definitions: Definition[];
  issues: Issue[];
}

interface Token {
  text: string;
  line: number;
  kind: 'word' | 'string' | 'punct' | 'eof';
  /** Commento nelle righe subito sopra. */
  lead: string;
  /** Commento sulla stessa riga, dopo il token. */
  trail: string;
}

class Fail extends Error {
  constructor(readonly code: IssueCode, readonly line: number, readonly detail = '') {
    super(code);
  }
}

const isWordChar = (c: string): boolean => /[A-Za-z0-9_.]/.test(c);

/** Divide in token in un solo passaggio; i commenti vengono attaccati al token vicino. */
function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let i = 0;
  let pending: string[] = [];
  let pendingEnd = 0;
  const comment = (text: string, start: number): void => {
    const last = tokens[tokens.length - 1];
    if (last && last.line === start) {
      last.trail = last.trail ? `${last.trail} ${text}` : text;
      return;
    }
    if (pending.length && start > pendingEnd + 1) pending = [];
    pending.push(text);
    pendingEnd = line;
  };
  const push = (text: string, kind: Token['kind']): void => {
    const lead = pending.length && line <= pendingEnd + 1 ? pending.join('\n').trim() : '';
    pending = [];
    tokens.push({ text, kind, line, lead, trail: '' });
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') {
      line++;
      i++;
    } else if (/\s/.test(c)) i++;
    else if (c === '/' && src[i + 1] === '/') {
      let end = src.indexOf('\n', i);
      if (end < 0) end = src.length;
      comment(src.slice(i + 2, end).trim(), line);
      i = end;
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) throw new Fail('syntax', line, '/*');
      const start = line;
      const body = src.slice(i + 2, end).split('\n');
      line += body.length - 1;
      comment(body.map((l) => l.trim().replace(/^\*+/, '').trim()).join('\n').trim(), start);
      i = end + 2;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      let value = '';
      while (j < src.length && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\') j++;
        value += src[j++] ?? '';
      }
      if (src[j] !== c) throw new Fail('syntax', line, c);
      push(value, 'string');
      i = j + 1;
    } else if (isWordChar(c)) {
      let j = i + 1;
      while (j < src.length && isWordChar(src[j])) j++;
      push(src.slice(i, j), 'word');
      i = j;
    } else {
      push(c, 'punct');
      i++;
    }
  }
  tokens.push({ text: '', kind: 'eof', line, lead: '', trail: '' });
  return tokens;
}

const IDENT = /^[A-Za-z_]\w*$/;
const TYPE_NAME = /^\.?[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;
const INTEGER = /^(?:0[xX][0-9a-fA-F]+|\d+)$/;

class Parser {
  private pos = 0;
  private items = 0;
  readonly file: ProtoFile = { syntax: 'proto2', package: '', imports: [], definitions: [], issues: [] };

  constructor(private readonly tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private next(): Token {
    const t = this.peek();
    if (t.kind === 'eof') throw new Fail('syntax', t.line, 'EOF');
    this.pos++;
    return t;
  }

  private is(text: string): boolean {
    const t = this.peek();
    return t.kind !== 'string' && t.text === text;
  }

  private accept(text: string): boolean {
    if (!this.is(text)) return false;
    this.pos++;
    return true;
  }

  private expect(text: string): Token {
    const t = this.next();
    if (t.kind === 'string' || t.text !== text) throw new Fail('syntax', t.line, t.text);
    return t;
  }

  private match(re: RegExp): Token {
    const t = this.next();
    if (t.kind !== 'word' || !re.test(t.text)) throw new Fail('syntax', t.line, t.text);
    return t;
  }

  private integer(signed = false): number {
    const negative = signed && this.accept('-');
    const t = this.match(INTEGER);
    const n = Number(t.text.length > 1 && t.text[0] === '0' && !/x/i.test(t.text) ? `0o${t.text.slice(1)}` : t.text);
    if (!Number.isFinite(n)) throw new Fail('syntax', t.line, t.text);
    return negative ? -n : n;
  }

  /** Salta fino al «;» (compreso), tenendo conto delle parentesi annidate dei valori delle opzioni. */
  private skipStatement(): void {
    let depth = 0;
    for (;;) {
      const t = this.next();
      if (t.kind === 'string') continue;
      if (t.text === '{' || t.text === '[' || t.text === '(') depth++;
      else if (t.text === '}' || t.text === ']' || t.text === ')') depth--;
      else if (t.text === ';' && depth <= 0) return;
      if (depth < 0) throw new Fail('syntax', t.line, t.text);
    }
  }

  private count(): void {
    if (++this.items > MAX_ITEMS) throw new Fail('tooMany', this.peek().line);
  }

  private commentOf(start: Token): string {
    const end = this.tokens[this.pos - 1];
    return [start.lead, end.trail || (end.text === '{' ? '' : start.trail)].filter(Boolean).join('\n');
  }

  parse(): ProtoFile {
    let declared = false;
    while (this.peek().kind !== 'eof') {
      const t = this.peek();
      if (this.accept(';')) continue;
      if (t.text === 'syntax' || t.text === 'edition') {
        this.next();
        this.expect('=');
        const value = this.next();
        this.expect(';');
        declared = true;
        if (t.text === 'edition') {
          this.file.syntax = 'editions';
          this.file.issues.push({ code: 'editions', level: 'warning', line: t.line, name: value.text });
        } else if (value.text === 'proto2' || value.text === 'proto3') this.file.syntax = value.text;
        else throw new Fail('syntax', value.line, value.text);
      } else if (t.text === 'package') {
        this.next();
        this.file.package = this.match(TYPE_NAME).text;
        this.expect(';');
      } else if (t.text === 'import') {
        this.next();
        if (!this.accept('public')) this.accept('weak');
        const path = this.next();
        if (path.kind !== 'string') throw new Fail('syntax', path.line, path.text);
        this.file.imports.push(path.text);
        this.expect(';');
      } else if (t.text === 'option') this.skipStatement();
      else if (t.text === 'message') this.message('', 1);
      else if (t.text === 'enum') this.enumeration('');
      else if (t.text === 'service') this.service();
      else if (t.text === 'extend') this.extend('', 1);
      else throw new Fail('syntax', t.line, t.text);
    }
    if (!declared) this.file.issues.push({ code: 'noSyntax', level: 'warning', line: 1, name: '' });
    return this.file;
  }

  private definition(kind: Definition['kind'], name: string, start: Token): Definition {
    this.count();
    const def: Definition = {
      kind, name, comment: this.commentOf(start), line: start.line, fields: [], values: [], rpcs: [], oneofs: [],
      reserved: [], reservedNames: [], extensions: [], allowAlias: false,
    };
    this.file.definitions.push(def);
    return def;
  }

  private message(prefix: string, depth: number): void {
    const start = this.next();
    const name = prefix + this.match(IDENT).text;
    this.expect('{');
    this.messageBody(this.definition('message', name, start), depth);
  }

  private messageBody(def: Definition, depth: number): void {
    if (depth > MAX_DEPTH) throw new Fail('tooDeep', def.line);
    while (!this.accept('}')) {
      if (this.accept(';')) continue;
      const t = this.peek();
      // una parola chiave vale come tale solo se non è il tipo di un campo («message m = 1;» è lecito)
      if (t.text === 'message' && this.peek(2).text === '{') this.message(`${def.name}.`, depth + 1);
      else if (t.text === 'enum' && this.peek(2).text === '{') this.enumeration(`${def.name}.`);
      else if (t.text === 'extend' && this.peek(2).text === '{') this.extend(`${def.name}.`, depth + 1);
      else if (t.text === 'oneof' && this.peek(2).text === '{') this.oneof(def, depth);
      else if (t.text === 'option') this.skipStatement();
      else if (t.text === 'reserved' && this.peek(2).text !== '=') this.reserved(def, MAX_FIELD_NUMBER);
      else if (t.text === 'extensions' && this.peek(2).text !== '=') this.extensions(def);
      else this.field(def, '', depth);
    }
  }

  private oneof(def: Definition, depth: number): void {
    this.next();
    const name = this.match(IDENT).text;
    def.oneofs.push(name);
    this.expect('{');
    while (!this.accept('}')) {
      if (this.accept(';')) continue;
      if (this.is('option')) this.skipStatement();
      else this.field(def, name, depth);
    }
  }

  private field(def: Definition, oneof: string, depth: number): void {
    this.count();
    const start = this.peek();
    let label: Field['label'] = '';
    if ((start.text === 'optional' || start.text === 'required' || start.text === 'repeated') && this.peek(2).text !== '=') {
      label = start.text;
      this.next();
    }
    let keyType = '';
    let type: string;
    let group = false;
    if (this.is('map') && this.peek(1).text === '<') {
      this.next();
      this.expect('<');
      keyType = this.match(TYPE_NAME).text;
      this.expect(',');
      type = this.match(TYPE_NAME).text;
      this.expect('>');
    } else if (this.is('group') && this.peek(2).text === '=') {
      this.next();
      group = true;
      type = this.peek().text;
    } else type = this.match(TYPE_NAME).text;
    const nameToken = this.match(IDENT);
    this.expect('=');
    const number = this.integer();
    const options = this.fieldOptions();
    const field: Field = {
      name: group ? nameToken.text.toLowerCase() : nameToken.text,
      number, type, label, keyType, oneof,
      jsonName: options.jsonName, options: options.text, comment: '', line: start.line,
    };
    def.fields.push(field);
    if (group) {
      if (this.file.syntax === 'proto3') this.issue('groupProto3', start.line, nameToken.text);
      this.expect('{');
      field.type = `${def.name}.${nameToken.text}`;
      field.comment = this.commentOf(start);
      this.messageBody(this.definition('message', field.type, start), depth + 1);
    } else {
      this.expect(';');
      field.comment = this.commentOf(start);
    }
    if (oneof && label) this.issue('oneofLabel', start.line, field.name);
    if (keyType && label) this.issue('oneofLabel', start.line, field.name);
    if (this.file.syntax === 'proto2' && !label && !oneof && !keyType) this.issue('noLabel', start.line, field.name);
    if (this.file.syntax === 'proto3' && label === 'required') this.issue('requiredProto3', start.line, field.name);
    if (this.file.syntax === 'proto3' && options.hasDefault) this.issue('defaultProto3', start.line, field.name);
    if (keyType && !/^(?:(?:s|u)?int(?:32|64)|s?fixed(?:32|64)|bool|string)$/.test(keyType)) this.issue('mapKey', start.line, field.name);
  }

  private fieldOptions(): { text: string; jsonName: string; hasDefault: boolean } {
    const out = { text: '', jsonName: '', hasDefault: false };
    if (!this.is('[')) return out;
    const parts: string[] = [];
    let depth = 0;
    do {
      const t = this.next();
      if (t.kind !== 'string') {
        if (t.text === '[' || t.text === '{') depth++;
        else if (t.text === ']' || t.text === '}') depth--;
        else if (t.text === ';') throw new Fail('syntax', t.line, t.text);
        else if (t.text === 'json_name' && this.is('=') && this.peek(1).kind === 'string') out.jsonName = this.peek(1).text;
        else if (t.text === 'default' && this.is('=')) out.hasDefault = true;
      }
      parts.push(t.kind === 'string' ? JSON.stringify(t.text) : t.text);
    } while (depth > 0);
    out.text = parts.slice(1, -1).join(' ').replaceAll(' ,', ',');
    return out;
  }

  private reserved(def: Definition, max: number): void {
    this.next();
    do {
      const t = this.peek();
      // nomi: stringhe in proto2/proto3, identificatori nelle editions
      if (t.kind === 'string' || (t.kind === 'word' && IDENT.test(t.text))) def.reservedNames.push(this.next().text);
      else def.reserved.push(this.range(max));
      this.count();
    } while (this.accept(','));
    this.expect(';');
  }

  private range(max: number): { from: number; to: number } {
    const from = this.integer(true);
    if (!this.accept('to')) return { from, to: from };
    return { from, to: this.accept('max') ? max : this.integer(true) };
  }

  private extensions(def: Definition): void {
    this.next();
    do {
      def.extensions.push(this.range(MAX_FIELD_NUMBER));
      this.count();
    } while (this.accept(','));
    if (this.is('[')) this.fieldOptions();
    this.expect(';');
  }

  private enumeration(prefix: string): void {
    const start = this.next();
    const name = prefix + this.match(IDENT).text;
    this.expect('{');
    const def = this.definition('enum', name, start);
    while (!this.accept('}')) {
      if (this.accept(';')) continue;
      const t = this.peek();
      if (t.text === 'option' && this.peek(1).text !== '=') {
        if (this.peek(1).text === 'allow_alias') def.allowAlias = this.peek(3).text === 'true';
        this.skipStatement();
      } else if (t.text === 'reserved' && this.peek(1).text !== '=') this.reserved(def, 2_147_483_647);
      else {
        this.count();
        const value = this.match(IDENT).text;
        this.expect('=');
        const number = this.integer(true);
        this.fieldOptions();
        this.expect(';');
        def.values.push({ name: value, number, comment: this.commentOf(t), line: t.line });
      }
    }
  }

  private service(): void {
    const start = this.next();
    const name = this.match(IDENT).text;
    this.expect('{');
    const def = this.definition('service', name, start);
    while (!this.accept('}')) {
      if (this.accept(';')) continue;
      const t = this.peek();
      if (t.text === 'option') {
        this.skipStatement();
        continue;
      }
      this.count();
      this.expect('rpc');
      const rpcName = this.match(IDENT).text;
      const side = (): [string, boolean] => {
        this.expect('(');
        const stream = this.is('stream') && this.peek(1).text !== ')';
        if (stream) this.next();
        const type = this.match(TYPE_NAME).text;
        this.expect(')');
        return [type, stream];
      };
      const [request, clientStream] = side();
      this.expect('returns');
      const [response, serverStream] = side();
      if (this.accept('{')) {
        while (!this.accept('}')) if (!this.accept(';')) this.skipStatement();
      } else this.expect(';');
      def.rpcs.push({ name: rpcName, request, response, clientStream, serverStream, comment: this.commentOf(t), line: t.line });
    }
  }

  private extend(prefix: string, depth: number): void {
    const start = this.next();
    const target = this.match(TYPE_NAME).text;
    this.expect('{');
    const def = this.definition('extend', prefix + target, start);
    while (!this.accept('}')) if (!this.accept(';')) this.field(def, '', depth);
  }

  private issue(code: IssueCode, line: number, name: string, level: Issue['level'] = 'error'): void {
    this.file.issues.push({ code, level, line, name });
  }
}

export function parseProto(src: string): ProtoFile {
  const empty: ProtoFile = { syntax: 'proto2', package: '', imports: [], definitions: [], issues: [] };
  if (src.length > MAX_INPUT) return { ...empty, issues: [{ code: 'tooBig', level: 'error', line: 1, name: '' }] };
  try {
    const file = new Parser(tokenize(src)).parse();
    check(file);
    file.issues = file.issues.sort((a, b) => a.line - b.line).slice(0, MAX_ISSUES);
    return file;
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    return { ...empty, issues: [{ code: e.code, level: 'error', line: e.line, name: e.detail }] };
  }
}

const SCALARS: Record<string, unknown> = {
  double: 0, float: 0, int32: 0, uint32: 0, sint32: 0, fixed32: 0, sfixed32: 0,
  int64: '0', uint64: '0', sint64: '0', fixed64: '0', sfixed64: '0',
  bool: false, string: '', bytes: '',
};

/** Forma JSON dei tipi noti di google.protobuf. */
const WELL_KNOWN: Record<string, unknown> = {
  Timestamp: '1970-01-01T00:00:00Z', Duration: '0s', FieldMask: '', Empty: {}, Struct: {}, Value: null, ListValue: [],
  Any: { '@type': '' }, NullValue: null,
  DoubleValue: 0, FloatValue: 0, Int32Value: 0, UInt32Value: 0, Int64Value: '0', UInt64Value: '0',
  BoolValue: false, StringValue: '', BytesValue: '',
};

function wellKnown(type: string): { value: unknown } | null {
  const name = /^\.?google\.protobuf\.(\w+)$/.exec(type)?.[1];
  return name && Object.hasOwn(WELL_KNOWN, name) ? { value: WELL_KNOWN[name] } : null;
}

/** Risoluzione dei nomi come protoc: dall'ambito più interno verso l'esterno; il punto iniziale indica un nome assoluto. */
function resolver(file: ProtoFile): (type: string, scope: string) => Definition | null {
  const pkg = file.package ? `${file.package}.` : '';
  const types = new Map<string, Definition>();
  for (const d of file.definitions) if (d.kind === 'message' || d.kind === 'enum') types.set(pkg + d.name, d);
  return (type, scope) => {
    if (type.startsWith('.')) return types.get(type.slice(1)) ?? null;
    const parts = (pkg + scope).split('.').filter(Boolean);
    for (let i = parts.length; i >= 0; i--) {
      const found = types.get([...parts.slice(0, i), type].join('.'));
      if (found) return found;
    }
    return null;
  };
}

function check(file: ProtoFile): void {
  const resolve = resolver(file);
  const add = (code: IssueCode, line: number, name: string, level: Issue['level'] = 'error'): void => {
    if (file.issues.length < MAX_ISSUES) file.issues.push({ code, level, line, name });
  };
  const inRanges = (n: number, ranges: { from: number; to: number }[]): boolean => ranges.some((r) => n >= r.from && n <= r.to);
  const typeNames = new Set<string>();
  const enumValues = new Map<string, Set<string>>();
  for (const d of file.definitions) {
    if (d.kind !== 'extend') {
      if (typeNames.has(d.name)) add('dupType', d.line, d.name);
      typeNames.add(d.name);
    }
    const reservedNames = new Set(d.reservedNames);
    const names = new Set<string>();
    const numbers = new Set<number>();
    if (d.kind === 'enum') {
      if (!d.values.length) add('enumEmpty', d.line, d.name);
      else if (file.syntax === 'proto3' && d.values[0].number !== 0) add('enumZero', d.values[0].line, d.name);
      // come in C++, i valori di enum vicini condividono lo stesso ambito
      const scope = d.name.slice(0, d.name.lastIndexOf('.') + 1);
      const siblings = enumValues.get(scope) ?? new Set<string>();
      enumValues.set(scope, siblings);
      for (const v of d.values) {
        const full = `${d.name}.${v.name}`;
        if (siblings.has(v.name)) add('enumDupName', v.line, full);
        siblings.add(v.name);
        if (numbers.has(v.number) && !d.allowAlias) add('enumDupValue', v.line, full);
        numbers.add(v.number);
        if (inRanges(v.number, d.reserved)) add('reservedNumber', v.line, full);
        if (reservedNames.has(v.name)) add('reservedName', v.line, full);
      }
    }
    for (const f of d.fields) {
      const full = `${d.name}.${f.name}`;
      if (names.has(f.name)) add('dupName', f.line, full);
      names.add(f.name);
      if (numbers.has(f.number)) add('dupNumber', f.line, full);
      numbers.add(f.number);
      if (f.number < 1 || f.number > MAX_FIELD_NUMBER) add('numberRange', f.line, full);
      else if (f.number >= 19000 && f.number <= 19999) add('implNumber', f.line, full);
      if (inRanges(f.number, d.reserved)) add('reservedNumber', f.line, full);
      if (reservedNames.has(f.name)) add('reservedName', f.line, full);
      if (inRanges(f.number, d.extensions)) add('extensionRange', f.line, full);
    }
    // con gli import il tipo può stare in un altro file: si segnala solo quando non ce ne sono
    if (file.imports.length) continue;
    const used = [
      ...d.fields.map((f) => ({ type: f.type, line: f.line })),
      ...d.rpcs.flatMap((r) => [{ type: r.request, line: r.line }, { type: r.response, line: r.line }]),
    ];
    for (const u of used) {
      if (!Object.hasOwn(SCALARS, u.type) && !wellKnown(u.type) && !resolve(u.type, d.name)) add('unknownType', u.line, u.type, 'warning');
    }
  }
}

/** Nome JSON di un campo, con la stessa regola di protoc: via i «_», maiuscola la lettera che segue. */
export function lowerCamel(name: string): string {
  let out = '';
  let upper = false;
  for (const c of name) {
    if (c === '_') upper = true;
    else {
      out += upper ? c.toUpperCase() : c;
      upper = false;
    }
  }
  return out;
}

/**
 * Scheletro ProtoJSON di un messaggio: tutti i campi con il valore predefinito, un elemento per liste e mappe,
 * il primo campo di ogni oneof. I messaggi che richiamano se stessi si fermano con {}.
 */
export function jsonSkeleton(file: ProtoFile, name: string): string {
  const resolve = resolver(file);
  const start = file.definitions.find((d) => d.kind === 'message' && d.name === name);
  if (!start) return '';
  let nodes = 0;
  const build = (def: Definition, seen: Set<Definition>): Record<string, unknown> => {
    const out: [string, unknown][] = [];
    const oneofs = new Set<string>();
    for (const f of def.fields) {
      if (f.oneof) {
        if (oneofs.has(f.oneof)) continue;
        oneofs.add(f.oneof);
      }
      if (++nodes > MAX_JSON_NODES) break;
      let value = valueOf(f.type, def.name, seen);
      if (f.keyType) {
        const key = f.keyType === 'string' ? 'key' : f.keyType === 'bool' ? 'false' : '0';
        value = { [key]: value };
      } else if (f.label === 'repeated') value = [value];
      out.push([f.jsonName || lowerCamel(f.name), value]);
    }
    return Object.fromEntries(out);
  };
  const valueOf = (type: string, scope: string, seen: Set<Definition>): unknown => {
    if (Object.hasOwn(SCALARS, type)) return SCALARS[type];
    const known = wellKnown(type);
    if (known) return known.value;
    const def = resolve(type, scope);
    if (!def) return {};
    if (def.kind === 'enum') return def.values[0]?.name ?? 0;
    if (seen.has(def) || seen.size >= MAX_JSON_DEPTH) return {};
    return build(def, new Set([...seen, def]));
  };
  return JSON.stringify(build(start, new Set([start])), null, 2);
}

/** Definizioni che corrispondono al testo cercato (nome, commento, campo, numero, valore o metodo). */
export function searchDefinitions(defs: Definition[], query: string): Definition[] {
  const q = query.trim().toLowerCase();
  if (!q) return defs;
  const has = (...parts: (string | number)[]): boolean => parts.some((p) => String(p).toLowerCase().includes(q));
  return defs.filter(
    (d) =>
      has(d.name, d.comment) ||
      d.fields.some((f) => has(f.name, f.type, f.comment) || String(f.number) === q) ||
      d.values.some((v) => has(v.name, v.comment) || String(v.number) === q) ||
      d.rpcs.some((r) => has(r.name, r.request, r.response, r.comment)),
  );
}
