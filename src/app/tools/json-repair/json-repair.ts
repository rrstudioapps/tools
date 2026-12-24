// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Parser tollerante: legge un JSON rotto, lo riscrive valido ed elenca ogni modifica.
// I numeri già validi restano scritti come sono (nessuna perdita di precisione) e le chiavi doppie non si perdono.

export const MAX_INPUT = 2_000_000;
export const MAX_FIXES = 200;
const MAX_DEPTH = 500;

export type FixCode =
  | 'fence' | 'textBefore' | 'textAfter' | 'escaped' | 'multiple' | 'missingBraces' | 'comment' | 'whitespace' | 'ellipsis'
  | 'trailingComma' | 'extraComma' | 'missingComma' | 'missingColon' | 'otherColon'
  | 'quotes' | 'unquotedKey' | 'unquotedValue' | 'innerQuote' | 'controlChar' | 'escape' | 'concat' | 'unclosedString'
  | 'literal' | 'toNull' | 'number' | 'leadingZero' | 'truncated' | 'call' | 'tuple'
  | 'unclosed' | 'mismatched' | 'extraClosing' | 'droppedKey' | 'duplicateKey';

/** Riparazioni in cui lo strumento ha dovuto scegliere: vanno controllate a mano. */
const DOUBTFUL: ReadonlySet<FixCode> = new Set<FixCode>([
  'textAfter', 'multiple', 'ellipsis', 'extraComma', 'unquotedValue', 'innerQuote', 'escape', 'unclosedString',
  'toNull', 'leadingZero', 'truncated', 'call', 'unclosed', 'mismatched', 'droppedKey', 'duplicateKey',
]);

export interface Fix {
  code: FixCode;
  /** Riga (da 1) nel testo di partenza. */
  line: number;
  detail: string;
  doubt: boolean;
}
export type Indent = 'pretty' | 'compact';
export type RepairResult =
  | { ok: true; output: string; fixes: Fix[]; total: number; doubts: number }
  | { ok: false; error: 'empty' | 'tooLarge' | 'tooDeep' | 'nothing' | 'ambiguous'; line: number };

type Node = { raw: string } | { items: Node[] } | { entries: [string, Node][] };

class Stop extends Error {
  constructor(readonly reason: 'tooDeep' | 'nothing' | 'ambiguous', readonly pos: number) {
    super(reason);
  }
}

const CLOSERS: Record<string, string> = { '"': '"', "'": "'", '`': '`', '“': '”“"', '”': '”“"', '„': '”“"', '‘': "’‘'", '’': "’‘'", '«': '»' };
const isQuote = (c: string): boolean => Object.prototype.hasOwnProperty.call(CLOSERS, c);
const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
const LITERALS = ['true', 'false', 'null'];
const VALUE_AFTER = /\/[/*]|#|-?\d|(?:true|false|null|True|False|None)\b|[\w$]+[ \t]*[:=]/y;
/** Caratteri attaccati a una parola che la rendono un testo unico: 2024/01/02, 12:30, don't. */
const GLUED = /\/(?![/*])|['(]|:\d/y;
const TO_NULL = new Set(['undefined', 'NaN', 'Infinity', '-Infinity', '+Infinity']);

/** Testo breve per l'elenco delle modifiche. */
const clip = (s: string): string => (s.length > 40 ? s.slice(0, 40) + '…' : s);

class Repairer {
  private i = 0;
  private total = 0;
  private doubts = 0;
  private readonly fixes: Fix[] = [];
  private readonly newlines: number[] = [];
  private readonly open: ('{' | '[')[] = [];

  constructor(private text: string, private end = text.length) {
    for (let n = text.indexOf('\n'); n >= 0; n = text.indexOf('\n', n + 1)) this.newlines.push(n);
  }

  line(pos: number): number {
    let lo = 0;
    let hi = this.newlines.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.newlines[mid] < pos) lo = mid + 1;
      else hi = mid;
    }
    return lo + 1;
  }

  private fix(code: FixCode, pos = this.i, detail = ''): void {
    const doubt = DOUBTFUL.has(code);
    this.total++;
    if (doubt) this.doubts++;
    if (this.fixes.length < MAX_FIXES) this.fixes.push({ code, line: this.line(pos), detail: clip(detail), doubt });
  }

  private peek(k = 0): string {
    return this.i + k < this.end ? this.text[this.i + k] : '';
  }

  /** Espressione "sticky" applicata nel punto corrente, senza superare la fine. */
  private match(re: RegExp): string {
    re.lastIndex = this.i;
    const m = re.exec(this.text);
    return m && this.i + m[0].length <= this.end ? m[0] : '';
  }

  /** Salta spazi e commenti, segnalando quelli che JSON non ammette. */
  private skip(): void {
    for (;;) {
      const c = this.peek();
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') this.i++;
      else if (c && /[\s\u200b]/.test(c)) {
        this.fix('whitespace');
        while (/[^\S \t\r\n]|\u200b/.test(this.peek())) this.i++;
      } else if (c === '#' || (c === '/' && this.peek(1) === '/')) {
        this.fix('comment');
        const n = this.text.indexOf('\n', this.i);
        this.i = n < 0 || n > this.end ? this.end : n;
      } else if (c === '/' && this.peek(1) === '*') {
        this.fix('comment');
        const n = this.text.indexOf('*/', this.i + 2);
        this.i = n < 0 || n + 2 > this.end ? this.end : n + 2;
      } else return;
    }
  }

  /** Puntini di sospensione lasciati al posto di altri elementi. */
  private skipEllipsis(): boolean {
    const dots = this.match(/\.{3,}|…/y);
    if (!dots) return false;
    this.fix('ellipsis');
    this.i += dots.length;
    return true;
  }

  /** Delimita la parte da leggere: blocco ``` , testo attorno, stringa con il JSON dentro. */
  private locate(): void {
    const first = /\S/.exec(this.text)?.[0];
    if (first !== '{' && first !== '[') {
      const fence = /```[\w-]*[ \t]*\r?\n?/g;
      for (let m = fence.exec(this.text); m; m = fence.exec(this.text)) {
        const from = m.index + m[0].length;
        const close = this.text.indexOf('```', from);
        const to = close < 0 ? this.text.length : close;
        if (/^\s*[{[]/.test(this.text.slice(from, to))) {
          this.fix('fence', m.index);
          this.i = from;
          this.end = to;
          return;
        }
        if (close < 0) break;
        fence.lastIndex = close + 3;
      }
    }
    this.skip();
    const c = this.peek();
    if (c === '{' || c === '[') return;
    // "chiave": … senza le graffe esterne
    if (isQuote(c) && this.match(/(["'])(?:\\.|(?!\1)[^\\\n])*\1\s*:/y)) return;
    // un solo valore semplice è già JSON
    if (isQuote(c) || this.match(/(?:[+-]?[\d.]+(?:[eE][+-]?\d+)?|true|false|null|True|False|None)\s*$/y)) return;
    const brace = this.text.slice(this.i, this.end).search(/[{[]/);
    if (brace < 0) throw new Stop('nothing', this.i);
    this.fix('textBefore', this.i, this.text.slice(this.i, this.i + brace).trim());
    this.i += brace;
  }

  run(): { root: Node; fixes: Fix[]; total: number; doubts: number } {
    if (this.text.charCodeAt(0) === 0xfeff) this.i = 1;
    this.locate();
    let root: Node;
    this.skip();
    if (isQuote(this.peek()) && this.match(/(["'])(?:\\.|(?!\1)[^\\\n])*\1\s*:/y)) {
      this.fix('missingBraces');
      root = this.members(false);
    } else root = this.value();
    root = this.rest(root);
    this.fixes.sort((a, b) => a.line - b.line);
    return { root, fixes: this.fixes, total: this.total, doubts: this.doubts };
  }

  /** Quello che segue il primo valore: altri valori (si riuniscono in un array) o testo da togliere. */
  private rest(first: Node): Node {
    const all = [first];
    for (;;) {
      this.skip();
      const c = this.peek();
      if (!c) break;
      if (c === '}' || c === ']') {
        this.fix('extraClosing', this.i, c);
        this.i++;
      } else if (c === ',' || c === ';') {
        const at = this.i++;
        this.skip();
        if (this.peek() !== '{' && this.peek() !== '[') this.fix(c === ',' ? 'trailingComma' : 'textAfter', at, c);
      } else if (c === '{' || c === '[') {
        if (all.length === 1) this.fix('multiple');
        all.push(this.value());
      } else {
        this.fix('textAfter', this.i, this.text.slice(this.i, Math.min(this.end, this.i + 60)).trim());
        break;
      }
    }
    return all.length === 1 ? first : { items: all };
  }

  private value(): Node {
    const c = this.peek();
    if (c === '{') return this.members(true);
    if (c === '[' || c === '(') return this.items();
    if (isQuote(c)) return { raw: JSON.stringify(this.concatenated()) };
    return this.bare();
  }

  private enter(kind: '{' | '['): void {
    this.open.push(kind);
    if (this.open.length > MAX_DEPTH) throw new Stop('tooDeep', this.i);
  }

  /** Chiusura di un contenitore: true se il contenitore è finito. */
  private closes(kind: '{' | '[', right: string): boolean {
    const c = this.peek();
    if (!c) {
      this.fix('unclosed', this.i, right);
      return true;
    }
    if (c === right) {
      this.i++;
      return true;
    }
    if (c !== '}' && c !== ']' && c !== ')') return false;
    const other = c === '}' ? '{' : '[';
    // la parentesi chiude un contenitore più esterno: qui ne manca una
    if (other !== kind && this.open.slice(0, -1).includes(other)) this.fix('unclosed', this.i, right);
    else {
      this.fix('mismatched', this.i, c);
      this.i++;
    }
    return true;
  }

  private items(): Node {
    const tuple = this.peek() === '(';
    if (tuple) this.fix('tuple');
    const right = tuple ? ')' : ']';
    this.enter('[');
    this.i++;
    const items: Node[] = [];
    let comma = -1;
    for (;;) {
      this.skip();
      if (this.skipEllipsis()) continue;
      const c = this.peek();
      if (comma >= 0 && (!c || c === ']' || c === '}' || c === right)) this.fix('trailingComma', comma);
      if (this.closes('[', right)) break;
      if (c === ',') {
        if (comma >= 0 || !items.length) this.fix('extraComma');
        else comma = this.i;
        this.i++;
        continue;
      }
      if (c === ':') throw new Stop('ambiguous', this.i);
      if (items.length && comma < 0) this.fix('missingComma');
      comma = -1;
      items.push(this.value());
    }
    this.open.pop();
    return { items };
  }

  private members(braces: boolean): Node {
    this.enter('{');
    if (braces) this.i++;
    const entries: [string, Node][] = [];
    const seen = new Set<string>();
    let comma = -1;
    let count = 0;
    for (;;) {
      this.skip();
      if (this.skipEllipsis()) continue;
      const c = this.peek();
      if (comma >= 0 && (!c || c === '}' || c === ']')) this.fix('trailingComma', comma);
      // senza graffe esterne la fine del testo è la fine normale
      if (!braces && !c) break;
      if (this.closes('{', '}')) break;
      if (c === ',') {
        if (comma >= 0 || !count) this.fix('extraComma');
        else comma = this.i;
        this.i++;
        continue;
      }
      if (c === '{' || c === '[' || c === ':' || c === '(') throw new Stop('ambiguous', this.i);
      if (count && comma < 0) this.fix('missingComma');
      comma = -1;
      count++;
      const at = this.i;
      const key = isQuote(c) ? this.concatenated() : this.bareKey();
      this.skip();
      const sep = this.match(/:|=>|=/y);
      if (sep) {
        if (sep !== ':') this.fix('otherColon', this.i, sep);
        this.i += sep.length;
        this.skip();
      }
      const next = this.peek();
      if (!next || next === ',' || next === '}' || next === ']') {
        this.fix('droppedKey', at, key);
        continue;
      }
      if (!sep) this.fix('missingColon', this.i, key);
      if (seen.has(key)) this.fix('duplicateKey', at, key);
      seen.add(key);
      entries.push([JSON.stringify(key), this.value()]);
    }
    this.open.pop();
    return { entries };
  }

  private bareKey(): string {
    // con i due punti più avanti sulla riga la chiave può contenere spazi
    const key = (this.match(/[^:=,{}[\]"\n]+(?=[:=])/y) || this.match(/[^\s:=,{}[\]"']+/y)).trimEnd();
    if (!key) throw new Stop('ambiguous', this.i);
    this.fix('unquotedKey', this.i, key);
    this.i += key.length;
    return key;
  }

  /** Stringa con eventuali "a" + "b". */
  private concatenated(): string {
    let out = this.string();
    for (;;) {
      const back = this.i;
      const before = [this.total, this.doubts, this.fixes.length];
      this.skip();
      if (this.peek() === '+') {
        this.i++;
        this.skip();
        if (isQuote(this.peek())) {
          this.fix('concat');
          out += this.string();
          continue;
        }
      }
      // nessuna concatenazione: si torna indietro, così i commenti non vengono contati due volte
      this.i = back;
      [this.total, this.doubts, this.fixes.length] = before;
      return out;
    }
  }

  /** La virgoletta nel punto corrente chiude la stringa, o fa parte del testo? */
  private endsString(strict: boolean): boolean {
    let j = this.i + 1;
    while (j < this.end && (this.text[j] === ' ' || this.text[j] === '\t' || this.text[j] === '\r')) j++;
    if (j >= this.end) return true;
    const next = this.text[j];
    if (',:}]+\n=)'.includes(next)) return true;
    const spaced = j > this.i + 1;
    if (isQuote(next) || next === '{' || next === '[') return spaced || !strict;
    if (!spaced || strict) return false;
    // un commento, un altro valore o una chiave; altro testo vuol dire che la virgoletta era dentro la frase
    VALUE_AFTER.lastIndex = j;
    return VALUE_AFTER.test(this.text);
  }

  private string(): string {
    const start = this.i;
    const quote = this.text[this.i];
    const closers = CLOSERS[quote];
    if (quote !== '"') this.fix('quotes', start, quote);
    this.i++;
    let out = '';
    let inner = false;
    let controls = false;
    for (;;) {
      const c = this.peek();
      if (!c) {
        this.fix('unclosedString', start);
        return out;
      }
      if (closers.includes(c)) {
        if (this.endsString(inner)) {
          this.i++;
          return out;
        }
        this.fix('innerQuote');
        inner = true;
        out += c;
        this.i++;
      } else if (c === '\\') {
        out += this.escape(quote);
      } else if (c < ' ') {
        // a capo seguito da una parentesi o da "chiave": — mancava la virgoletta di chiusura
        if (c === '\n' && this.match(/\n[ \t\r]*(?:[}\]]|"[^"\n]*"[ \t]*:)/y)) {
          this.fix('unclosedString', start);
          const trimmed = out.trimEnd();
          if (trimmed.endsWith(',')) {
            // la virgola in fondo alla riga era il separatore: la si rilegge
            this.i = this.text.lastIndexOf(',', this.i);
            return trimmed.slice(0, -1);
          }
          return out.replace(/\r$/, '');
        }
        if (!controls) this.fix('controlChar');
        controls = true;
        out += c;
        this.i++;
      } else {
        out += c;
        this.i++;
      }
    }
  }

  private escape(quote: string): string {
    const next = this.peek(1);
    const simple: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
    if (Object.prototype.hasOwnProperty.call(simple, next)) {
      this.i += 2;
      return simple[next];
    }
    const hex = this.match(/\\u[0-9a-fA-F]{4}|\\x[0-9a-fA-F]{2}/y);
    if (hex) {
      if (hex[1] === 'x') this.fix('escape', this.i, hex);
      this.i += hex.length;
      return String.fromCharCode(parseInt(hex.slice(2), 16));
    }
    // \' è lecito in JavaScript; negli altri casi la barra resta com'era (percorsi, espressioni regolari)
    if (next === "'" || (next === quote && next !== '')) {
      if (next !== "'" || quote !== "'") this.fix('escape', this.i, '\\' + next);
      this.i += 2;
      return next;
    }
    this.fix('escape', this.i, '\\' + next);
    this.i++;
    return '\\';
  }

  /** Numeri, parole e testi senza virgolette. */
  private bare(): Node {
    const start = this.i;
    const token = this.match(/[^\s,:{}[\]()"'/#]+/y);
    // ObjectId("…"), NumberLong(5), callback(…)
    const call = this.match(/(?:new\s+)?[A-Za-z_$][\w$.]*\(/y);
    if (call) {
      this.fix('call', start, call.slice(0, -1));
      this.enter('[');
      this.i += call.length;
      this.skip();
      const inside: Node = this.peek() === ')' ? { raw: 'null' } : this.value();
      this.skip();
      if (this.peek() !== ')') throw new Stop('ambiguous', start);
      this.i++;
      this.open.pop();
      return inside;
    }
    GLUED.lastIndex = start + token.length;
    return (GLUED.test(this.text) ? null : this.word(token, start)) ?? this.unquoted(start);
  }

  private word(token: string, start: number): Node | null {
    if (LITERALS.includes(token)) {
      this.i += token.length;
      return { raw: token };
    }
    const lower = token.toLowerCase();
    if (LITERALS.includes(lower) || token === 'None' || token === 'nil') {
      const raw = LITERALS.includes(lower) ? lower : 'null';
      this.fix('literal', start, token);
      this.i += token.length;
      return { raw };
    }
    if (TO_NULL.has(token)) {
      this.fix('toNull', start, token);
      this.i += token.length;
      return { raw: 'null' };
    }
    const number = this.number(token, start);
    if (number) {
      this.i = start + token.length;
      return number;
    }
    // parola tagliata a fine testo: tru, fals, nul
    const word = LITERALS.find((x) => token.length > 1 && x.startsWith(token));
    if (word && start + token.length >= this.end) {
      this.fix('truncated', start, token);
      this.i += token.length;
      return { raw: word };
    }
    return null;
  }

  private unquoted(start: number): Node {
    // lo sguardo avanti parte solo dal primo spazio di una serie: altrimenti il costo è quadratico
    const value = this.match(/(?:(?!(?<![ \t])[ \t]+(?:\/\/|\/\*|#|"))[^,{}[\]\n])+/y).trimEnd();
    if (!value) throw new Stop('ambiguous', start);
    this.fix('unquotedValue', start, value);
    this.i += value.length;
    return { raw: JSON.stringify(value) };
  }

  private number(token: string, start: number): Node | null {
    if (NUMBER.test(token)) return { raw: token };
    if (/^[+-]?0x[0-9a-f]+$/i.test(token)) {
      this.fix('number', start, token);
      const n = BigInt(token.replace(/^[+-]/, ''));
      return { raw: String(token.startsWith('-') ? -n : n) };
    }
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d*)?$/.test(token)) return null;
    // 007 o 00123 sono quasi sempre codici: diventano testo per non perdere gli zeri
    if (/^[+-]?0\d/.test(token)) {
      this.fix('leadingZero', start, token);
      return { raw: JSON.stringify(token) };
    }
    const cut = /[eE][+-]?$/.test(token);
    const clean = token
      .replace(/[eE][+-]?$/, '')
      .replace(/^\+/, '')
      .replace(/^(-?)\./, '$10.')
      .replace(/\.(?=$|[eE])/, '');
    if (!NUMBER.test(clean)) return null;
    this.fix(cut ? 'truncated' : 'number', start, token);
    return { raw: clean };
  }
}

function write(node: Node, pretty: boolean, pad: string, out: string[]): void {
  if ('raw' in node) {
    out.push(node.raw);
    return;
  }
  const array = 'items' in node;
  const size = array ? node.items.length : node.entries.length;
  out.push(array ? '[' : '{');
  const inner = pretty ? pad + '  ' : '';
  for (let k = 0; k < size; k++) {
    if (k) out.push(',');
    if (pretty) out.push('\n' + inner);
    if (array) write(node.items[k], pretty, inner, out);
    else {
      out.push(node.entries[k][0], pretty ? ': ' : ':');
      write(node.entries[k][1], pretty, inner, out);
    }
  }
  if (pretty && size) out.push('\n' + pad);
  out.push(array ? ']' : '}');
}

/** `{\"a\":1}`: JSON copiato come stringa, con le barre davanti alle virgolette. */
function unescaped(text: string): string | null {
  const t = text.trim();
  if (!/^[{[]\s*(?:[{[]\s*)*\\"/.test(t)) return null;
  try {
    return JSON.parse('"' + t.replace(/\r?\n/g, '\\n') + '"') as string;
  } catch {
    return null;
  }
}

export function repairJson(input: string, indent: Indent = 'pretty'): RepairResult {
  if (!input.trim()) return { ok: false, error: 'empty', line: 1 };
  if (input.length > MAX_INPUT) return { ok: false, error: 'tooLarge', line: 1 };
  const plain = unescaped(input);
  const repairer = new Repairer(plain ?? input);
  try {
    const { root, fixes, total, doubts } = repairer.run();
    const out: string[] = [];
    write(root, indent === 'pretty', '', out);
    const output = out.join('');
    if (plain !== null) fixes.unshift({ code: 'escaped', line: 1, detail: '', doubt: false });
    return { ok: true, output, fixes, total: total + (plain === null ? 0 : 1), doubts };
  } catch (e) {
    if (e instanceof Stop) return { ok: false, error: e.reason, line: repairer.line(e.pos) };
    if (e instanceof RangeError) return { ok: false, error: 'tooDeep', line: 1 };
    throw e;
  }
}
