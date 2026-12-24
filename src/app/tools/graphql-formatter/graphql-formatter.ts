// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Formattatore GraphQL con parser proprio (specifica GraphQL, ottobre 2021): documenti eseguibili e SDL.
// Il parser non costruisce un albero: controlla la grammatica e annota sui token gli a capo, il rientro e le virgole.
// La formattazione riscrive quei token, così restano i commenti e i valori scritti dall'utente.

export const MAX_INPUT = 500_000;
export const MAX_DEPTH = 100;

type TokenType = 'punct' | 'name' | 'int' | 'float' | 'string' | 'block' | 'eof';

interface Comment {
  text: string;
  /** Sulla stessa riga del token precedente. */
  trailing: boolean;
}

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  column: number;
  comments: Comment[];
  /** A capo prima del token: 0 nessuno, 1 riga nuova, 2 riga vuota. */
  nl: 0 | 1 | 2;
  indent: number;
  comma: boolean;
  omit: boolean;
}

export type ErrorCode = 'char' | 'string' | 'escape' | 'number' | 'expected' | 'variable' | 'fragmentOn' | 'enumValue' | 'description' | 'depth' | 'tooLarge';
/** Cose attese che vanno tradotte; le altre sono segni di punteggiatura o parole chiave. */
export type Wanted = 'name' | 'value' | 'type' | 'definition' | 'selection' | 'location' | 'operationType';

export interface GqlError {
  code: ErrorCode;
  line: number;
  column: number;
  wanted?: Wanted;
  /** Segno o parola attesa, oppure ciò che si è trovato. */
  token?: string;
  found?: string;
}

class Fail extends Error {
  constructor(readonly info: GqlError) {
    super(info.code);
  }
}

const NAME_START = /[_A-Za-z]/;
const NAME_CHAR = /[_0-9A-Za-z]/;
const PUNCT = '!$&():=@[]{|}';

export function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let comments: Comment[] = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;
  let lastLine = 0;

  const fail = (code: ErrorCode, at = i, found?: string): never => {
    throw new Fail({ code, line, column: at - lineStart + 1, found });
  };
  const newline = (end: number): void => {
    line++;
    lineStart = end;
  };
  const push = (type: TokenType, value: string, startLine: number, column: number): void => {
    tokens.push({ type, value, line: startLine, column, comments, nl: 0, indent: 0, comma: false, omit: false });
    comments = [];
    lastLine = line;
  };
  const digits = (): void => {
    if (!/[0-9]/.test(src[i] ?? '')) fail('number');
    while (/[0-9]/.test(src[i] ?? '')) i++;
  };

  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === ',' || c === '\ufeff') {
      i++;
    } else if (c === '\n' || c === '\r') {
      i += c === '\r' && src[i + 1] === '\n' ? 2 : 1;
      newline(i);
    } else if (c === '#') {
      const start = i;
      while (i < src.length && src[i] !== '\n' && src[i] !== '\r') i++;
      comments.push({ text: src.slice(start, i).trimEnd(), trailing: line === lastLine });
    } else if (PUNCT.includes(c)) {
      push('punct', c, line, i - lineStart + 1);
      i++;
    } else if (src.startsWith('...', i)) {
      push('punct', '...', line, i - lineStart + 1);
      i += 3;
    } else if (NAME_START.test(c)) {
      const start = i;
      while (i < src.length && NAME_CHAR.test(src[i])) i++;
      push('name', src.slice(start, i), line, start - lineStart + 1);
    } else if (c === '-' || (c >= '0' && c <= '9')) {
      const start = i;
      let type: TokenType = 'int';
      if (c === '-') i++;
      if (src[i] === '0') {
        i++;
        if (/[0-9]/.test(src[i] ?? '')) fail('number');
      } else digits();
      if (src[i] === '.') {
        type = 'float';
        i++;
        digits();
      }
      if (src[i] === 'e' || src[i] === 'E') {
        type = 'float';
        i++;
        if (src[i] === '+' || src[i] === '-') i++;
        digits();
      }
      if (src[i] === '.' || NAME_START.test(src[i] ?? '')) fail('number');
      push(type, src.slice(start, i), line, start - lineStart + 1);
    } else if (src.startsWith('"""', i)) {
      const start = i;
      const startLine = line;
      const column = i - lineStart + 1;
      i += 3;
      for (;;) {
        if (i >= src.length) throw new Fail({ code: 'string', line: startLine, column });
        if (src.startsWith('\\"""', i)) i += 4;
        else if (src.startsWith('"""', i)) break;
        else if (src[i] === '\n' || src[i] === '\r') {
          i += src[i] === '\r' && src[i + 1] === '\n' ? 2 : 1;
          newline(i);
        } else i++;
      }
      i += 3;
      push('block', src.slice(start, i), startLine, column);
    } else if (c === '"') {
      const start = i;
      i++;
      while (src[i] !== '"') {
        if (i >= src.length || src[i] === '\n' || src[i] === '\r') fail('string', start);
        if (src[i] === '\\') {
          const esc = /^\\(?:["\\/bfnrt]|u[0-9A-Fa-f]{4}|u\{[0-9A-Fa-f]{1,6}\})/.exec(src.slice(i, i + 10));
          if (!esc) fail('escape');
          else i += esc[0].length;
        } else i++;
      }
      i++;
      push('string', src.slice(start, i), line, start - lineStart + 1);
    } else {
      fail('char', i, String.fromCodePoint(src.codePointAt(i)!));
    }
  }
  push('eof', '', line, i - lineStart + 1);
  return tokens;
}

/** Valore di una stringa a blocco (algoritmo BlockStringValue della specifica); `raw` include le virgolette. */
export function blockStringValue(raw: string): string {
  const lines = raw.slice(3, -3).replace(/\\"""/g, '"""').split(/\r\n|\n|\r/);
  const indentOf = (l: string): number => l.length - l.replace(/^[ \t]+/, '').length;
  let common = Infinity;
  for (const l of lines.slice(1)) {
    const n = indentOf(l);
    if (n < l.length) common = Math.min(common, n);
  }
  if (common !== Infinity) for (let i = 1; i < lines.length; i++) lines[i] = lines[i].slice(common);
  const blank = (l: string): boolean => indentOf(l) === l.length;
  while (lines.length && blank(lines[0])) lines.shift();
  while (lines.length && blank(lines[lines.length - 1])) lines.pop();
  return lines.join('\n');
}

export interface Summary {
  operations: number;
  fragments: number;
  /** Definizioni ed estensioni di schema (SDL). */
  types: number;
}

const OPERATIONS = ['query', 'mutation', 'subscription'];
const EXECUTABLE_LOCATIONS = [
  'QUERY', 'MUTATION', 'SUBSCRIPTION', 'FIELD', 'FRAGMENT_DEFINITION', 'FRAGMENT_SPREAD', 'INLINE_FRAGMENT', 'VARIABLE_DEFINITION',
];
const TYPE_LOCATIONS = [
  'SCHEMA', 'SCALAR', 'OBJECT', 'FIELD_DEFINITION', 'ARGUMENT_DEFINITION', 'INTERFACE', 'UNION', 'ENUM', 'ENUM_VALUE',
  'INPUT_OBJECT', 'INPUT_FIELD_DEFINITION',
];

class Parser {
  private pos = 0;
  private level = 0;
  private nesting = 0;
  readonly summary: Summary = { operations: 0, fragments: 0, types: 0 };

  constructor(private readonly tokens: Token[]) {}

  private get tok(): Token {
    return this.tokens[this.pos];
  }

  private is(value: string): boolean {
    const t = this.tok;
    return (t.type === 'punct' || t.type === 'name') && t.value === value;
  }

  private fail(code: ErrorCode, extra: Partial<GqlError> = {}): never {
    const t = this.tok;
    throw new Fail({ code, line: t.line, column: t.column, found: t.value.slice(0, 30), ...extra });
  }

  private next(): Token {
    return this.tokens[this.pos++];
  }

  private eat(value: string): Token | null {
    return this.is(value) ? this.next() : null;
  }

  private expect(value: string): Token {
    return this.eat(value) ?? this.fail('expected', { token: value });
  }

  private name(wanted: Wanted = 'name'): Token {
    return this.tok.type === 'name' ? this.next() : this.fail('expected', { wanted });
  }

  private breakBefore(t: Token, nl: 1 | 2 = 1): void {
    t.nl = nl;
    t.indent = this.level;
  }

  private enter(): void {
    if (++this.nesting > MAX_DEPTH) this.fail('depth');
  }

  /** `{ elemento+ }` su più righe. */
  private block(item: () => void): void {
    this.expect('{');
    this.enter();
    this.level++;
    do {
      const first = this.tok;
      this.breakBefore(first);
      item();
    } while (!this.is('}'));
    this.level--;
    this.nesting--;
    this.breakBefore(this.next());
  }

  /** `open elemento+ close` sulla stessa riga; su più righe se un elemento ha descrizione o commenti. */
  private list(open: string, close: string, item: () => void, allowEmpty = false): void {
    this.expect(open);
    this.enter();
    const starts: Token[] = [];
    let multiline = false;
    this.level++;
    while (!this.is(close) || (!allowEmpty && starts.length === 0)) {
      const first = this.tok;
      if (first.type === 'eof') this.fail('expected', { token: close });
      if (first.comments.length || first.type === 'string' || first.type === 'block') multiline = true;
      first.comma = starts.length > 0;
      starts.push(first);
      item();
    }
    this.level--;
    this.nesting--;
    const end = this.next();
    if (multiline && open === '(') {
      for (const t of starts) {
        t.nl = 1;
        t.indent = this.level + 1;
        t.comma = false;
      }
      this.breakBefore(end);
    }
  }

  document(): void {
    let first = true;
    do {
      const start = this.tok;
      if (!first) this.breakBefore(start, 2);
      first = false;
      this.definition();
    } while (this.tok.type !== 'eof');
  }

  private definition(): void {
    if (this.is('{')) {
      this.summary.operations++;
      this.selectionSet();
    } else if (OPERATIONS.some((o) => this.is(o))) {
      this.operation();
    } else if (this.is('fragment')) {
      this.fragment();
    } else if (this.eat('extend')) {
      this.summary.types++;
      this.typeSystem(true);
    } else {
      const described = this.description();
      this.summary.types++;
      if (described && (this.is('{') || this.is('fragment') || OPERATIONS.some((o) => this.is(o)))) this.fail('description');
      this.typeSystem(false);
    }
  }

  private description(): boolean {
    if (this.tok.type !== 'string' && this.tok.type !== 'block') return false;
    this.next();
    this.breakBefore(this.tok);
    return true;
  }

  private operation(): void {
    this.summary.operations++;
    this.next();
    if (this.tok.type === 'name') this.next();
    if (this.is('(')) this.list('(', ')', () => this.variableDefinition());
    this.directives(false);
    this.selectionSet();
  }

  private variableDefinition(): void {
    this.expect('$');
    this.name();
    this.expect(':');
    this.type();
    if (this.eat('=')) this.value(true);
    this.directives(true);
  }

  private fragment(): void {
    this.summary.fragments++;
    this.next();
    if (this.is('on')) this.fail('fragmentOn');
    this.name();
    this.expect('on');
    this.name('type');
    this.directives(false);
    this.selectionSet();
  }

  private selectionSet(): void {
    if (!this.is('{')) this.fail('expected', { token: '{' });
    this.block(() => this.selection());
  }

  private selection(): void {
    if (this.eat('...')) {
      if (this.tok.type === 'name' && !this.is('on')) {
        this.next();
        this.directives(false);
        return;
      }
      if (this.eat('on')) this.name('type');
      this.directives(false);
      this.selectionSet();
      return;
    }
    this.name('selection');
    if (this.eat(':')) this.name();
    if (this.is('(')) this.arguments(false);
    this.directives(false);
    if (this.is('{')) this.selectionSet();
  }

  private arguments(constant: boolean): void {
    this.list('(', ')', () => {
      this.name();
      this.expect(':');
      this.value(constant);
    });
  }

  private directives(constant: boolean): void {
    while (this.eat('@')) {
      this.name();
      if (this.is('(')) this.arguments(constant);
    }
  }

  private value(constant: boolean): void {
    const t = this.tok;
    if (this.is('$')) {
      if (constant) this.fail('variable');
      this.next();
      this.name();
    } else if (this.is('[')) {
      this.list('[', ']', () => this.value(constant), true);
    } else if (this.is('{')) {
      this.list('{', '}', () => {
        this.name();
        this.expect(':');
        this.value(constant);
      }, true);
    } else if (t.type === 'int' || t.type === 'float' || t.type === 'string' || t.type === 'block' || t.type === 'name') {
      this.next();
    } else {
      this.fail('expected', { wanted: 'value' });
    }
  }

  private type(): void {
    if (this.eat('[')) {
      this.enter();
      this.type();
      this.nesting--;
      this.expect(']');
    } else this.name('type');
    this.eat('!');
  }

  /** Dopo l'eventuale descrizione o «extend»: un'estensione deve aggiungere almeno qualcosa. */
  private typeSystem(extension: boolean): void {
    const keyword = this.tok;
    const word = keyword.type === 'name' ? keyword.value : '';
    const known = ['schema', 'scalar', 'type', 'interface', 'union', 'enum', 'input', ...(extension ? [] : ['directive'])];
    if (!known.includes(word)) this.fail('expected', { wanted: 'definition' });
    this.next();
    if (word === 'directive') return this.directiveDefinition();
    if (word !== 'schema') this.name();
    let added = false;
    if ((word === 'type' || word === 'interface') && this.eat('implements')) {
      this.separated('&', () => this.name('type'));
      added = true;
    }
    if (this.is('@')) {
      this.directives(true);
      added = true;
    }
    // un'estensione senza direttive né interfacce deve avere il corpo; «schema» lo vuole sempre
    const required = extension ? !added : word === 'schema';
    if (word === 'union') {
      if (this.eat('=')) this.separated('|', () => this.name('type'));
      else if (required) this.fail('expected', { token: '=' });
    } else if (word === 'scalar') {
      if (required) this.fail('expected', { token: '@' });
    } else if (this.is('{')) {
      this.block(() => this.member(word));
    } else if (required) {
      this.fail('expected', { token: '{' });
    }
  }

  /** Elenco con separatore (`&` o `|`); quello iniziale, facoltativo, non viene riscritto. */
  private separated(separator: string, item: () => void): void {
    const lead = this.eat(separator);
    if (lead) lead.omit = true;
    do item();
    while (this.eat(separator));
  }

  private member(kind: string): void {
    if (kind === 'schema') {
      if (!OPERATIONS.some((o) => this.is(o))) this.fail('expected', { wanted: 'operationType' });
      this.next();
      this.expect(':');
      this.name('type');
      return;
    }
    this.description();
    if (kind === 'enum') {
      if (this.is('true') || this.is('false') || this.is('null')) this.fail('enumValue');
      this.name();
      this.directives(true);
    } else if (kind === 'input') {
      this.inputValue();
    } else {
      this.name();
      if (this.is('(')) this.list('(', ')', () => this.argumentDefinition());
      this.expect(':');
      this.type();
      this.directives(true);
    }
  }

  private argumentDefinition(): void {
    this.description();
    this.inputValue();
  }

  private inputValue(): void {
    this.name();
    this.expect(':');
    this.type();
    if (this.eat('=')) this.value(true);
    this.directives(true);
  }

  private directiveDefinition(): void {
    this.expect('@');
    this.name();
    if (this.is('(')) this.list('(', ')', () => this.argumentDefinition());
    this.eat('repeatable');
    this.expect('on');
    this.separated('|', () => {
      if (![...EXECUTABLE_LOCATIONS, ...TYPE_LOCATIONS].some((l) => this.is(l))) this.fail('expected', { wanted: 'location' });
      this.next();
    });
  }
}

export interface Document {
  tokens: Token[];
  summary: Summary;
}

export type ParseResult = { ok: true; doc: Document } | { ok: false; error: GqlError };

export function parseGraphql(src: string): ParseResult {
  if (src.length > MAX_INPUT) return { ok: false, error: { code: 'tooLarge', line: 1, column: 1 } };
  try {
    const tokens = tokenize(src);
    const parser = new Parser(tokens);
    parser.document();
    return { ok: true, doc: { tokens, summary: parser.summary } };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, error: e.info };
    throw e;
  }
}

/** Stringa a blocco rientrata; se il nuovo rientro ne cambierebbe il valore resta com'è scritta. */
function reindentBlock(raw: string, pad: string): string {
  if (!/[\r\n]/.test(raw)) return raw;
  const value = blockStringValue(raw);
  const body = value
    .replace(/"""/g, '\\"""')
    .split('\n')
    .map((l) => (l ? pad + l : ''))
    .join('\n');
  const out = `"""\n${body}\n${pad}"""`;
  return blockStringValue(out) === value ? out : raw;
}

/** Spazio tra due token sulla stessa riga. */
function spaced(prev: Token, cur: Token, anonymousOperation: boolean): boolean {
  const c = cur.type === 'punct' ? cur.value : '';
  const p = prev.type === 'punct' ? prev.value : '';
  if (c === ')' || c === ']' || c === '}' || c === ':' || c === '!') return false;
  if (c === '(') return anonymousOperation;
  if (p === '(' || p === '[' || p === '{' || p === '$' || p === '@') return false;
  // «...Nome» attaccato, «... on Tipo» e «... @direttiva» staccati
  if (p === '...') return c !== '' || cur.value === 'on';
  return true;
}

export function formatGraphql(doc: Document, indent: 2 | 4): string {
  let out = '';
  let prev: Token | null = null;
  let forced = false; // un commento in coda obbliga ad andare a capo
  let level = 0;
  const pad = (n: number): string => ' '.repeat(n * indent);

  for (let i = 0; i < doc.tokens.length; i++) {
    const t = doc.tokens[i];
    if (t.nl) level = t.indent;
    // i commenti prima di «}» o «)» stanno al rientro del contenuto
    const inner = t.nl && (t.value === '}' || t.value === ')') ? level + 1 : level;
    const trailing = t.comments.filter((c) => c.trailing);
    for (const c of trailing) {
      out += ' ' + c.text;
      forced = true;
    }
    const own = t.comments.filter((c) => !c.trailing);
    if (own.length) {
      if (out) out += t.nl === 2 ? '\n\n' : '\n';
      out += own.map((c) => pad(inner) + c.text).join('\n');
      forced = true;
    }
    if (t.type === 'eof') break;
    if (t.omit) continue;

    const newline = t.nl > 0 || forced;
    if (out && newline) out += (t.nl === 2 && !own.length ? '\n\n' : '\n') + pad(level);
    else if (prev) {
      if (t.comma) out += ',';
      // «query (…)» senza nome: la parola chiave apre una definizione (riga vuota prima, o inizio documento)
      const anonymous = OPERATIONS.includes(prev.value) && (prev === doc.tokens[0] || prev.nl === 2);
      if (t.comma || spaced(prev, t, anonymous)) out += ' ';
    }
    out += t.type === 'block' ? reindentBlock(t.value, pad(level)) : t.value;
    forced = false;
    prev = t;
  }
  return out + '\n';
}

const isNumber = (t: Token): boolean => t.type === 'int' || t.type === 'float';
const isWord = (t: Token): boolean => t.type === 'name' || isNumber(t);
const isString = (t: Token): boolean => t.type === 'string' || t.type === 'block';

/** Forma più corta: niente commenti né virgole, spazi solo dove due token si fonderebbero. */
export function minifyGraphql(doc: Document): string {
  let out = '';
  let prev: Token | null = null;
  for (const t of doc.tokens) {
    if (t.omit || t.type === 'eof') continue;
    if (prev && ((isWord(prev) && isWord(t)) || (isNumber(prev) && t.value === '...') || (isString(prev) && isString(t)))) out += ' ';
    // la stringa a blocco diventa una stringa normale con lo stesso valore, su una riga
    out += t.type === 'block' ? JSON.stringify(blockStringValue(t.value)) : t.value;
    prev = t;
  }
  return out;
}
