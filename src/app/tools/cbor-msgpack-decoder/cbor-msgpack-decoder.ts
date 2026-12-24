// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// CBOR (RFC 8949) e MessagePack: decodifica verso un albero che conserva i tipi, notazione diagnostica,
// conversione in JSON e ritorno.
import { Base64Error, base64ToBytes } from '../../shared/base64';

export type Format = 'cbor' | 'msgpack';
export type Encoding = 'auto' | 'hex' | 'base64';

export const MAX_BYTES = 1024 * 1024;
export const MAX_TEXT = 3_500_000;
export const MAX_DEPTH = 200;
export const MAX_ITEMS = 200_000;

export type Node =
  | { t: 'int'; v: bigint }
  | { t: 'bytes'; v: Uint8Array; chunks?: Uint8Array[] }
  | { t: 'text'; v: string; chunks?: string[] }
  | { t: 'array'; items: Node[]; indef?: boolean }
  | { t: 'map'; entries: [Node, Node][]; indef?: boolean }
  | { t: 'tag'; tag: bigint; value: Node }
  | { t: 'float'; v: number }
  | { t: 'bool'; v: boolean }
  | { t: 'null' }
  | { t: 'undefined' }
  | { t: 'simple'; v: number }
  | { t: 'ext'; type: number; data: Uint8Array }
  | { t: 'time'; sec: bigint; nsec: number };

export type ErrorCode =
  | 'empty' | 'too-large' | 'hex' | 'base64' | 'truncated' | 'reserved' | 'break' | 'chunk' | 'simple'
  | 'utf8' | 'depth' | 'items' | 'unused' | 'json' | 'json-dup' | 'surrogate' | 'range';

/** Errore con codice stabile (tradotto dall'interfaccia) e posizione: byte per i binari, carattere per il JSON. */
export class CodecError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly at = 0,
  ) {
    super(code);
  }
}

// ---------------------------------------------------------------------------------------------- testo ↔ byte

export function bytesToHex(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (const b of bytes) parts.push(b.toString(16).padStart(2, '0'));
  return parts.join('');
}

/** Hex con spazi, due punti, virgole, trattini o prefissi 0x; null se non è hex valido. */
export function hexToBytes(text: string): Uint8Array | null {
  const clean = text.replace(/0x/gi, '').replace(/[\s:,\-]+/g, '');
  if (clean.length % 2 || /[^0-9a-f]/i.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function parseInput(text: string, encoding: Encoding): { bytes: Uint8Array; encoding: 'hex' | 'base64' } {
  if (text.length > MAX_TEXT) throw new CodecError('too-large');
  if (!text.trim()) throw new CodecError('empty');
  let bytes: Uint8Array | null = null;
  let used: 'hex' | 'base64' = 'hex';
  if (encoding !== 'base64') bytes = hexToBytes(text);
  if (!bytes && encoding === 'hex') throw new CodecError('hex');
  if (!bytes) {
    used = 'base64';
    try {
      bytes = base64ToBytes(text);
    } catch (e) {
      if (e instanceof Base64Error || e instanceof DOMException) throw new CodecError('base64');
      throw e;
    }
  }
  if (!bytes.length) throw new CodecError('empty');
  if (bytes.length > MAX_BYTES) throw new CodecError('too-large');
  return { bytes, encoding: used };
}

// ---------------------------------------------------------------------------------------------- lettura

class Reader {
  pos = 0;
  private count = 0;
  private readonly view: DataView;
  private readonly utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get left(): number {
    return this.bytes.length - this.pos;
  }

  private need(n: number | bigint): number {
    if (n > this.left) throw new CodecError('truncated', this.bytes.length);
    const at = this.pos;
    this.pos += Number(n);
    return at;
  }

  item(depth: number): void {
    if (depth > MAX_DEPTH) throw new CodecError('depth', this.pos);
    if (++this.count > MAX_ITEMS) throw new CodecError('items', this.pos);
  }

  u8(): number {
    return this.view.getUint8(this.need(1));
  }
  peek(): number {
    if (!this.left) throw new CodecError('truncated', this.pos);
    return this.bytes[this.pos];
  }
  uint(size: 1 | 2 | 4 | 8): bigint {
    const at = this.need(size);
    if (size === 8) return this.view.getBigUint64(at);
    return BigInt(size === 1 ? this.view.getUint8(at) : size === 2 ? this.view.getUint16(at) : this.view.getUint32(at));
  }
  int(size: 1 | 2 | 4 | 8): bigint {
    return BigInt.asIntN(size * 8, this.uint(size));
  }
  f16(): number {
    const h = this.view.getUint16(this.need(2));
    const exp = (h >> 10) & 0x1f;
    const mant = h & 0x3ff;
    const v = exp === 0 ? mant * 2 ** -24 : exp !== 31 ? (mant + 1024) * 2 ** (exp - 25) : mant ? NaN : Infinity;
    return h & 0x8000 ? -v : v;
  }
  f32(): number {
    return this.view.getFloat32(this.need(4));
  }
  f64(): number {
    return this.view.getFloat64(this.need(8));
  }
  raw(n: number | bigint): Uint8Array {
    const at = this.need(n);
    return this.bytes.subarray(at, this.pos);
  }
  text(n: number | bigint): string {
    const at = this.pos;
    const raw = this.raw(n);
    try {
      return this.utf8.decode(raw);
    } catch {
      throw new CodecError('utf8', at);
    }
  }
}

// ---------------------------------------------------------------------------------------------- CBOR

const BREAK = 0xff;

/** Argomento della testa di un elemento; null per la lunghezza indefinita (ai = 31). */
function cborArg(r: Reader, ai: number, at: number): bigint | null {
  if (ai < 24) return BigInt(ai);
  if (ai === 24) return r.uint(1);
  if (ai === 25) return r.uint(2);
  if (ai === 26) return r.uint(4);
  if (ai === 27) return r.uint(8);
  if (ai === 31) return null;
  throw new CodecError('reserved', at);
}

function cborItem(r: Reader, depth: number): Node {
  r.item(depth);
  const at = r.pos;
  const head = r.u8();
  const major = head >> 5;
  const ai = head & 0x1f;

  if (major === 7) {
    if (ai === 20 || ai === 21) return { t: 'bool', v: ai === 21 };
    if (ai === 22) return { t: 'null' };
    if (ai === 23) return { t: 'undefined' };
    if (ai < 20) return { t: 'simple', v: ai };
    if (ai === 24) {
      const v = r.u8();
      if (v < 32) throw new CodecError('simple', at);
      return { t: 'simple', v };
    }
    if (ai === 25) return { t: 'float', v: r.f16() };
    if (ai === 26) return { t: 'float', v: r.f32() };
    if (ai === 27) return { t: 'float', v: r.f64() };
    throw new CodecError(ai === 31 ? 'break' : 'reserved', at);
  }

  const arg = cborArg(r, ai, at);
  if (arg === null && (major < 2 || major === 6)) throw new CodecError('reserved', at);

  switch (major) {
    case 0:
      return { t: 'int', v: arg as bigint };
    case 1:
      return { t: 'int', v: -1n - (arg as bigint) };
    case 2:
    case 3: {
      if (arg !== null) return major === 2 ? { t: 'bytes', v: r.raw(arg) } : { t: 'text', v: r.text(arg) };
      // stringa a pezzi: ogni pezzo è una stringa di lunghezza definita dello stesso tipo
      const chunks: Node[] = [];
      while (r.peek() !== BREAK) {
        const next = r.peek();
        if (next >> 5 !== major || (next & 0x1f) === 31) throw new CodecError('chunk', r.pos);
        chunks.push(cborItem(r, depth + 1));
      }
      r.u8();
      if (major === 3) {
        const parts = chunks.map((c) => (c as Extract<Node, { t: 'text' }>).v);
        return { t: 'text', v: parts.join(''), chunks: parts };
      }
      const parts = chunks.map((c) => (c as Extract<Node, { t: 'bytes' }>).v);
      return { t: 'bytes', v: concat(parts), chunks: parts };
    }
    case 4: {
      const items: Node[] = [];
      if (arg === null) {
        while (r.peek() !== BREAK) items.push(cborItem(r, depth + 1));
        r.u8();
        return { t: 'array', items, indef: true };
      }
      for (let i = 0n; i < arg; i++) items.push(cborItem(r, depth + 1));
      return { t: 'array', items };
    }
    case 5: {
      const entries: [Node, Node][] = [];
      if (arg === null) {
        while (r.peek() !== BREAK) entries.push([cborItem(r, depth + 1), cborItem(r, depth + 1)]);
        r.u8();
        return { t: 'map', entries, indef: true };
      }
      for (let i = 0n; i < arg; i++) entries.push([cborItem(r, depth + 1), cborItem(r, depth + 1)]);
      return { t: 'map', entries };
    }
    default:
      return { t: 'tag', tag: arg as bigint, value: cborItem(r, depth + 1) };
  }
}

// ---------------------------------------------------------------------------------------------- MessagePack

function mpArray(r: Reader, n: bigint, depth: number): Node {
  const items: Node[] = [];
  for (let i = 0n; i < n; i++) items.push(mpItem(r, depth + 1));
  return { t: 'array', items };
}

function mpMap(r: Reader, n: bigint, depth: number): Node {
  const entries: [Node, Node][] = [];
  for (let i = 0n; i < n; i++) entries.push([mpItem(r, depth + 1), mpItem(r, depth + 1)]);
  return { t: 'map', entries };
}

/** Estensione; il tipo -1 è il timestamp (4, 8 o 12 byte). */
function mpExt(r: Reader, size: bigint): Node {
  const type = Number(r.int(1));
  const data = r.raw(size);
  if (type === -1) {
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let sec: bigint | null = null;
    let nsec = 0;
    if (data.length === 4) sec = BigInt(v.getUint32(0));
    else if (data.length === 8) {
      const all = v.getBigUint64(0);
      nsec = Number(all >> 34n);
      sec = all & 0x3ffffffffn;
    } else if (data.length === 12) {
      nsec = v.getUint32(0);
      sec = v.getBigInt64(4);
    }
    if (sec !== null && nsec < 1_000_000_000) return { t: 'time', sec, nsec };
  }
  return { t: 'ext', type, data };
}

function mpItem(r: Reader, depth: number): Node {
  r.item(depth);
  const at = r.pos;
  const b = r.u8();
  if (b <= 0x7f) return { t: 'int', v: BigInt(b) };
  if (b >= 0xe0) return { t: 'int', v: BigInt(b - 256) };
  if (b <= 0x8f) return mpMap(r, BigInt(b & 0x0f), depth);
  if (b <= 0x9f) return mpArray(r, BigInt(b & 0x0f), depth);
  if (b <= 0xbf) return { t: 'text', v: r.text(b & 0x1f) };
  switch (b) {
    case 0xc0: return { t: 'null' };
    case 0xc2: return { t: 'bool', v: false };
    case 0xc3: return { t: 'bool', v: true };
    case 0xc4: return { t: 'bytes', v: r.raw(r.uint(1)) };
    case 0xc5: return { t: 'bytes', v: r.raw(r.uint(2)) };
    case 0xc6: return { t: 'bytes', v: r.raw(r.uint(4)) };
    case 0xc7: return mpExt(r, r.uint(1));
    case 0xc8: return mpExt(r, r.uint(2));
    case 0xc9: return mpExt(r, r.uint(4));
    case 0xca: return { t: 'float', v: r.f32() };
    case 0xcb: return { t: 'float', v: r.f64() };
    case 0xcc: return { t: 'int', v: r.uint(1) };
    case 0xcd: return { t: 'int', v: r.uint(2) };
    case 0xce: return { t: 'int', v: r.uint(4) };
    case 0xcf: return { t: 'int', v: r.uint(8) };
    case 0xd0: return { t: 'int', v: r.int(1) };
    case 0xd1: return { t: 'int', v: r.int(2) };
    case 0xd2: return { t: 'int', v: r.int(4) };
    case 0xd3: return { t: 'int', v: r.int(8) };
    case 0xd4: return mpExt(r, 1n);
    case 0xd5: return mpExt(r, 2n);
    case 0xd6: return mpExt(r, 4n);
    case 0xd7: return mpExt(r, 8n);
    case 0xd8: return mpExt(r, 16n);
    case 0xd9: return { t: 'text', v: r.text(r.uint(1)) };
    case 0xda: return { t: 'text', v: r.text(r.uint(2)) };
    case 0xdb: return { t: 'text', v: r.text(r.uint(4)) };
    case 0xdc: return mpArray(r, r.uint(2), depth);
    case 0xdd: return mpArray(r, r.uint(4), depth);
    case 0xde: return mpMap(r, r.uint(2), depth);
    case 0xdf: return mpMap(r, r.uint(4), depth);
    default: throw new CodecError('unused', at);
  }
}

/** Decodifica tutti gli elementi di primo livello (più di uno = sequenza, RFC 8742). */
export function decode(bytes: Uint8Array, format: Format): Node[] {
  if (!bytes.length) throw new CodecError('empty');
  if (bytes.length > MAX_BYTES) throw new CodecError('too-large');
  const r = new Reader(bytes);
  const out: Node[] = [];
  while (r.left) out.push(format === 'cbor' ? cborItem(r, 0) : mpItem(r, 0));
  return out;
}

// ---------------------------------------------------------------------------------------------- uscita

export function floatText(v: number): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : v > 0 ? 'Infinity' : '-Infinity';
  if (Object.is(v, -0)) return '-0.0';
  const s = String(v);
  if (s.includes('.')) return s;
  return s.includes('e') ? s.replace('e', '.0e') : `${s}.0`;
}

function bytesLiteral(b: Uint8Array): string {
  return `h'${bytesToHex(b)}'`;
}

/** Tag 2 e 3 (bignum): il valore intero, se il contenuto è una stringa di byte. */
function bignum(node: Extract<Node, { t: 'tag' }>): bigint | null {
  if ((node.tag !== 2n && node.tag !== 3n) || node.value.t !== 'bytes' || node.value.v.length > 1024) return null;
  const n = node.value.v.length ? BigInt(`0x${bytesToHex(node.value.v)}`) : 0n;
  return node.tag === 2n ? n : -1n - n;
}

/** Secondi in data ISO 8601 con i nanosecondi; null se fuori dall'intervallo delle date. */
export function timeText(sec: bigint, nsec: number): string | null {
  if (sec > 253402300799n || sec < -62167219200n) return null;
  const iso = new Date(Number(sec) * 1000).toISOString().slice(0, 19);
  const frac = nsec ? `.${String(nsec).padStart(9, '0').replace(/0+$/, '')}` : '';
  return `${iso}${frac}Z`;
}

/** Notazione diagnostica (RFC 8949, sezione 8); per MessagePack si aggiungono ext() e timestamp(). */
export function diagnostic(node: Node): string {
  switch (node.t) {
    case 'int': return String(node.v);
    case 'float': return floatText(node.v);
    case 'bool': return String(node.v);
    case 'null': return 'null';
    case 'undefined': return 'undefined';
    case 'simple': return `simple(${node.v})`;
    case 'bytes':
      if (!node.chunks) return bytesLiteral(node.v);
      return node.chunks.length ? `(_ ${node.chunks.map(bytesLiteral).join(', ')})` : "''_";
    case 'text':
      if (!node.chunks) return JSON.stringify(node.v);
      return node.chunks.length ? `(_ ${node.chunks.map((c) => JSON.stringify(c)).join(', ')})` : '""_';
    case 'array': return `[${node.indef ? '_ ' : ''}${node.items.map(diagnostic).join(', ')}]`;
    case 'map': return `{${node.indef ? '_ ' : ''}${node.entries.map(([k, v]) => `${diagnostic(k)}: ${diagnostic(v)}`).join(', ')}}`;
    case 'tag': {
      const big = bignum(node);
      return big === null ? `${node.tag}(${diagnostic(node.value)})` : String(big);
    }
    case 'ext': return `ext(${node.type}, ${bytesLiteral(node.data)})`;
    case 'time': return `timestamp(${node.sec}, ${node.nsec})`;
  }
}

/** Cose che in JSON si perdono o cambiano. */
export type Warning = 'bytes' | 'nonfinite' | 'undefined' | 'key' | 'dup' | 'tag' | 'bigint' | 'ext';

type BytesAs = 'base64url' | 'base64' | 'base16';

function encodeBytes(b: Uint8Array, as: BytesAs): string {
  if (as === 'base16') return bytesToHex(b);
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  const std = btoa(bin);
  return as === 'base64' ? std : std.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function block(open: string, close: string, parts: string[], pad: string): string {
  if (!parts.length) return open + close;
  return `${open}\n${pad}  ${parts.join(`,\n${pad}  `)}\n${pad}${close}`;
}

function json(node: Node, pad: string, warn: Set<Warning>, as: BytesAs): string {
  // oltre una certa profondità il rientro non cresce più, per non gonfiare il testo
  const inner = pad.length < 40 ? `${pad}  ` : pad;
  switch (node.t) {
    case 'int':
      if (node.v > 9007199254740991n || node.v < -9007199254740991n) warn.add('bigint');
      return String(node.v);
    case 'float':
      if (!Number.isFinite(node.v)) {
        warn.add('nonfinite');
        return 'null';
      }
      return floatText(node.v);
    case 'bool': return String(node.v);
    case 'null': return 'null';
    case 'undefined':
    case 'simple':
      warn.add('undefined');
      return 'null';
    case 'bytes':
      warn.add('bytes');
      return JSON.stringify(encodeBytes(node.v, as));
    case 'text': return JSON.stringify(node.v);
    case 'array': return block('[', ']', node.items.map((n) => json(n, inner, warn, as)), pad);
    case 'map': {
      const out = new Map<string, string>();
      for (const [k, v] of node.entries) {
        let key: string;
        if (k.t === 'text') key = k.v;
        else {
          warn.add('key');
          key = diagnostic(k);
        }
        if (out.has(key)) warn.add('dup');
        out.set(key, json(v, inner, warn, as));
      }
      return block('{', '}', [...out].map(([k, v]) => `${JSON.stringify(k)}: ${v}`), pad);
    }
    case 'tag': {
      const big = bignum(node);
      if (big !== null) return json({ t: 'int', v: big }, pad, warn, as);
      warn.add('tag');
      // tag 21, 22, 23: indicano come rendere in testo le stringhe di byte contenute
      const next: BytesAs = node.tag === 21n ? 'base64url' : node.tag === 22n ? 'base64' : node.tag === 23n ? 'base16' : as;
      return json(node.value, pad, warn, next);
    }
    case 'ext':
      warn.add('ext');
      return block('{', '}', [`"ext": ${node.type}`, `"data": ${JSON.stringify(encodeBytes(node.data, 'base64'))}`], pad);
    case 'time': {
      warn.add('ext');
      const iso = timeText(node.sec, node.nsec);
      return iso === null ? String(node.sec) : JSON.stringify(iso);
    }
  }
}

/** JSON indentato. Gli interi grandi restano esatti; più elementi di primo livello diventano un array. */
export function toJson(nodes: Node[]): { text: string; warnings: Warning[] } {
  const warn = new Set<Warning>();
  const node: Node = nodes.length === 1 ? nodes[0] : { t: 'array', items: nodes };
  const text = json(node, '', warn, 'base64url');
  return { text, warnings: [...warn] };
}

// ---------------------------------------------------------------------------------------------- JSON → binario

/** Lettore JSON che distingue interi (esatti, anche enormi) e numeri con virgola o esponente. */
export function parseJson(text: string): Node {
  if (text.length > MAX_TEXT) throw new CodecError('too-large');
  if (!text.trim()) throw new CodecError('empty');
  let i = 0;
  let count = 0;
  const fail = (code: ErrorCode = 'json', at = i): never => {
    throw new CodecError(code, at + 1);
  };
  const ws = (): void => {
    while (i < text.length && ' \t\r\n'.includes(text[i])) i++;
  };
  const string = (): string => {
    const start = i;
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    if (i >= text.length) fail('json', start);
    i++;
    let s: string;
    try {
      s = JSON.parse(text.slice(start, i)) as string;
    } catch {
      return fail('json', start);
    }
    if (/\p{Surrogate}/u.test(s)) fail('surrogate', start);
    return s;
  };
  const value = (depth: number): Node => {
    if (depth > MAX_DEPTH) fail('depth');
    if (++count > MAX_ITEMS) fail('items');
    ws();
    const c = text[i];
    if (c === '"') return { t: 'text', v: string() };
    if (c === '[' || c === '{') {
      const close = c === '[' ? ']' : '}';
      const items: Node[] = [];
      const entries: [Node, Node][] = [];
      const keys = new Set<string>();
      i++;
      ws();
      if (text[i] === close) i++;
      else {
        for (;;) {
          if (close === ']') items.push(value(depth + 1));
          else {
            ws();
            if (text[i] !== '"') fail();
            const at = i;
            const key = string();
            if (keys.has(key)) fail('json-dup', at);
            keys.add(key);
            ws();
            if (text[i] !== ':') fail();
            i++;
            entries.push([{ t: 'text', v: key }, value(depth + 1)]);
          }
          ws();
          if (text[i] === ',') i++;
          else if (text[i] === close) {
            i++;
            break;
          } else fail();
        }
      }
      return close === ']' ? { t: 'array', items } : { t: 'map', entries };
    }
    for (const [word, node] of [['true', { t: 'bool', v: true }], ['false', { t: 'bool', v: false }], ['null', { t: 'null' }]] as const) {
      if (text.startsWith(word, i)) {
        i += word.length;
        return node;
      }
    }
    const num = /-?(?:0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/y;
    num.lastIndex = i;
    const m = num.exec(text);
    if (!m) return fail();
    const at = i;
    i += m[0].length;
    if (m[1] === undefined && m[2] === undefined) {
      if (m[0].length > 1000) fail('range', at);
      // «-0» non ha un intero corrispondente: resta un numero in virgola mobile
      return m[0] === '-0' ? { t: 'float', v: -0 } : { t: 'int', v: BigInt(m[0]) };
    }
    const v = Number(m[0]);
    if (!Number.isFinite(v)) fail('range', at);
    return { t: 'float', v };
  };
  const root = value(0);
  ws();
  if (i < text.length) fail();
  return root;
}

class Writer {
  private buf = new Uint8Array(256);
  private view = new DataView(this.buf.buffer);
  length = 0;

  private reserve(n: number): number {
    const at = this.length;
    this.length += n;
    if (this.length > MAX_BYTES * 4) throw new CodecError('too-large');
    if (this.length > this.buf.length) {
      const next = new Uint8Array(Math.max(this.buf.length * 2, this.length));
      next.set(this.buf);
      this.buf = next;
      this.view = new DataView(next.buffer);
    }
    return at;
  }
  u8(v: number): void {
    const at = this.reserve(1);
    this.view.setUint8(at, v);
  }
  uint(size: 1 | 2 | 4 | 8, v: bigint): void {
    const at = this.reserve(size);
    if (size === 1) this.view.setUint8(at, Number(v));
    else if (size === 2) this.view.setUint16(at, Number(v));
    else if (size === 4) this.view.setUint32(at, Number(v));
    else this.view.setBigUint64(at, BigInt.asUintN(64, v));
  }
  float(size: 4 | 8, v: number): void {
    const at = this.reserve(size);
    if (size === 4) this.view.setFloat32(at, v);
    else this.view.setFloat64(at, v);
  }
  raw(b: Uint8Array): void {
    const at = this.reserve(b.length);
    this.buf.set(b, at);
  }
  done(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

/** Bit della mezza precisione se il valore ci sta senza perdite, altrimenti null. */
function halfBits(v: number): number | null {
  if (Number.isNaN(v)) return 0x7e00;
  const sign = v < 0 || Object.is(v, -0) ? 0x8000 : 0;
  const a = Math.abs(v);
  if (a === Infinity) return sign | 0x7c00;
  if (a < 2 ** -14) {
    const m = a * 2 ** 24;
    return Number.isInteger(m) ? sign | m : null;
  }
  if (a > 65504) return null;
  let exp = Math.floor(Math.log2(a));
  if (2 ** exp > a) exp--;
  const m = (a / 2 ** exp - 1) * 1024;
  return Number.isInteger(m) ? sign | ((exp + 15) << 10) | m : null;
}

function cborHead(w: Writer, major: number, n: bigint): void {
  const m = major << 5;
  if (n < 24n) w.u8(m | Number(n));
  else {
    const [ai, size] = n <= 0xffn ? [24, 1 as const] : n <= 0xffffn ? [25, 2 as const] : n <= 0xffffffffn ? [26, 4 as const] : [27, 8 as const];
    w.u8(m | ai);
    w.uint(size, n);
  }
}

function writeCbor(w: Writer, node: Node): void {
  switch (node.t) {
    case 'int': {
      const major = node.v < 0n ? 1 : 0;
      const n = node.v < 0n ? -1n - node.v : node.v;
      if (n <= 0xffffffffffffffffn) cborHead(w, major, n);
      else {
        // oltre i 64 bit: bignum (tag 2 o 3)
        let hex = n.toString(16);
        if (hex.length % 2) hex = `0${hex}`;
        cborHead(w, 6, major ? 3n : 2n);
        writeCbor(w, { t: 'bytes', v: hexToBytes(hex) as Uint8Array });
      }
      return;
    }
    case 'float': {
      const half = halfBits(node.v);
      if (half !== null) {
        w.u8(0xf9);
        w.uint(2, BigInt(half));
      } else if (Math.fround(node.v) === node.v) {
        w.u8(0xfa);
        w.float(4, node.v);
      } else {
        w.u8(0xfb);
        w.float(8, node.v);
      }
      return;
    }
    case 'bool': w.u8(node.v ? 0xf5 : 0xf4); return;
    case 'null': w.u8(0xf6); return;
    case 'text': {
      const b = new TextEncoder().encode(node.v);
      cborHead(w, 3, BigInt(b.length));
      w.raw(b);
      return;
    }
    case 'bytes':
      cborHead(w, 2, BigInt(node.v.length));
      w.raw(node.v);
      return;
    case 'array':
      cborHead(w, 4, BigInt(node.items.length));
      for (const n of node.items) writeCbor(w, n);
      return;
    case 'map':
      cborHead(w, 5, BigInt(node.entries.length));
      for (const [k, v] of node.entries) {
        writeCbor(w, k);
        writeCbor(w, v);
      }
      return;
    default:
      // gli altri tipi non nascono mai da un JSON
      throw new CodecError('json');
  }
}

/** Testa di stringa, array o mappa MessagePack nella forma più corta. */
function mpLength(w: Writer, n: number, fix: number, fixMax: number, c8: number | null, c16: number): void {
  if (n <= fixMax) w.u8(fix | n);
  else if (c8 !== null && n <= 0xff) {
    w.u8(c8);
    w.u8(n);
  } else if (n <= 0xffff) {
    w.u8(c16);
    w.uint(2, BigInt(n));
  } else {
    w.u8(c16 + 1);
    w.uint(4, BigInt(n));
  }
}

function mpInt(w: Writer, v: bigint): void {
  if (v > 0xffffffffffffffffn || v < -0x8000000000000000n) throw new CodecError('range');
  const put = (code: number, size: 1 | 2 | 4 | 8): void => {
    w.u8(code);
    w.uint(size, BigInt.asUintN(size * 8, v));
  };
  if (v >= -32n && v <= 127n) w.u8(Number(BigInt.asUintN(8, v)));
  else if (v >= 0n) {
    if (v <= 0xffn) put(0xcc, 1);
    else if (v <= 0xffffn) put(0xcd, 2);
    else if (v <= 0xffffffffn) put(0xce, 4);
    else put(0xcf, 8);
  } else if (v >= -0x80n) put(0xd0, 1);
  else if (v >= -0x8000n) put(0xd1, 2);
  else if (v >= -0x80000000n) put(0xd2, 4);
  else put(0xd3, 8);
}

function writeMsgpack(w: Writer, node: Node): void {
  switch (node.t) {
    case 'int': mpInt(w, node.v); return;
    case 'float':
      if (Math.fround(node.v) === node.v) {
        w.u8(0xca);
        w.float(4, node.v);
      } else {
        w.u8(0xcb);
        w.float(8, node.v);
      }
      return;
    case 'bool': w.u8(node.v ? 0xc3 : 0xc2); return;
    case 'null': w.u8(0xc0); return;
    case 'text': {
      const b = new TextEncoder().encode(node.v);
      mpLength(w, b.length, 0xa0, 31, 0xd9, 0xda);
      w.raw(b);
      return;
    }
    case 'array':
      mpLength(w, node.items.length, 0x90, 15, null, 0xdc);
      for (const n of node.items) writeMsgpack(w, n);
      return;
    case 'map':
      mpLength(w, node.entries.length, 0x80, 15, null, 0xde);
      for (const [k, v] of node.entries) {
        writeMsgpack(w, k);
        writeMsgpack(w, v);
      }
      return;
    default:
      throw new CodecError('json');
  }
}

/** Codifica un testo JSON in CBOR (forma preferita) o MessagePack. */
export function encodeJson(text: string, format: Format): Uint8Array {
  const node = parseJson(text);
  const w = new Writer();
  (format === 'cbor' ? writeCbor : writeMsgpack)(w, node);
  return w.done();
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
