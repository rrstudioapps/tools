// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Lettore ASN.1 BER/DER (X.690): albero con offset, lunghezze e valori leggibili.
import { base64ToBytes } from '../../shared/base64';
import { OID_NAMES } from './asn1-oids';

export const MAX_BYTES = 1024 * 1024;
export const MAX_TEXT = 3_500_000;
export const MAX_DEPTH = 64;
export const MAX_NODES = 20_000;

export type Note = 'length' | 'indefinite' | 'tag-form' | 'primitive';

export interface Asn1Node {
  /** Posizione del primo byte del tag nel buffer. */
  offset: number;
  headerLength: number;
  /** Lunghezza del contenuto (per la forma indefinita, senza i due byte finali). */
  length: number;
  /** 0 universal, 1 application, 2 context, 3 private. */
  cls: 0 | 1 | 2 | 3;
  constructed: boolean;
  tag: number;
  indefinite: boolean;
  /** Figli di un elemento costruito, oppure il contenuto DER di una stringa di byte o di bit. */
  children: Asn1Node[];
  /** I figli stanno dentro un OCTET STRING o BIT STRING. */
  encapsulated: boolean;
  notes: Note[];
}

export type ErrorCode =
  | 'empty' | 'too-large' | 'format' | 'encrypted' | 'truncated' | 'tag' | 'length' | 'indefinite' | 'eoc' | 'depth' | 'nodes';

export class Asn1Error extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly at = 0,
  ) {
    super(code);
  }
}

// ---------------------------------------------------------------------------------------------- ingresso

export interface Block {
  /** Etichetta PEM (vuota per hex, base64 e file DER). */
  label: string;
  bytes: Uint8Array;
}

export type InputKind = 'pem' | 'hex' | 'base64' | 'der';

function hexToBytes(text: string): Uint8Array | null {
  const clean = text.replace(/0x/gi, '').replace(/[\s:,]+/g, '');
  if (!clean || clean.length % 2 || /[^0-9a-f]/i.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function fromBase64(text: string): Uint8Array {
  try {
    return base64ToBytes(text);
  } catch {
    throw new Asn1Error('format');
  }
}

function pemBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const re = /-----BEGIN ([^-\r\n]*)-----([\s\S]*?)-----END \1-----/g;
  for (const m of text.matchAll(re)) {
    const lines = m[2].split(/\r?\n/);
    // eventuali intestazioni «Nome: valore» (vecchio formato OpenSSL)
    if (lines.some((l) => /^Proc-Type:.*ENCRYPTED/.test(l.trim()))) throw new Asn1Error('encrypted');
    const body = lines.filter((l) => !l.includes(':')).join('');
    blocks.push({ label: m[1], bytes: fromBase64(body) });
    if (blocks.length > 100) throw new Asn1Error('too-large');
  }
  if (!blocks.length) throw new Asn1Error('format');
  return blocks;
}

/** Riconosce PEM, hex o base64. */
export function readText(text: string): { kind: InputKind; blocks: Block[] } {
  if (text.length > MAX_TEXT) throw new Asn1Error('too-large');
  if (!text.trim()) throw new Asn1Error('empty');
  let result: { kind: InputKind; blocks: Block[] };
  if (text.includes('-----BEGIN')) result = { kind: 'pem', blocks: pemBlocks(text) };
  else {
    const hex = hexToBytes(text);
    result = hex ? { kind: 'hex', blocks: [{ label: '', bytes: hex }] } : { kind: 'base64', blocks: [{ label: '', bytes: fromBase64(text) }] };
  }
  if (result.blocks.some((b) => b.bytes.length > MAX_BYTES)) throw new Asn1Error('too-large');
  if (result.blocks.every((b) => !b.bytes.length)) throw new Asn1Error('empty');
  return result;
}

/** Un file può essere un PEM (testo) oppure DER grezzo. */
export function readFile(bytes: Uint8Array): { kind: InputKind; blocks: Block[] } {
  if (bytes.length > MAX_BYTES) throw new Asn1Error('too-large');
  if (!bytes.length) throw new Asn1Error('empty');
  const text = new TextDecoder().decode(bytes);
  if (text.includes('-----BEGIN')) return { kind: 'pem', blocks: pemBlocks(text) };
  return { kind: 'der', blocks: [{ label: '', bytes }] };
}

// ---------------------------------------------------------------------------------------------- lettura

interface State {
  data: Uint8Array;
  deep: boolean;
  count: number;
}

/** Legge un elemento fra `pos` ed `end`; restituisce il nodo e la posizione successiva. */
function element(s: State, pos: number, end: number, depth: number): [Asn1Node, number] {
  if (depth > MAX_DEPTH) throw new Asn1Error('depth', pos);
  if (++s.count > MAX_NODES) throw new Asn1Error('nodes', pos);
  const { data } = s;
  const start = pos;
  const next = (): number => {
    if (pos >= end) throw new Asn1Error('truncated', pos);
    return data[pos++];
  };
  const first = next();
  const cls = (first >> 6) as Asn1Node['cls'];
  const constructed = (first & 0x20) !== 0;
  const notes: Note[] = [];
  let tag = first & 0x1f;
  if (tag === 0x1f) {
    tag = 0;
    let b = next();
    if (b === 0x80) notes.push('tag-form');
    for (;;) {
      tag = tag * 128 + (b & 0x7f);
      if (tag > 0xffffffff) throw new Asn1Error('tag', start);
      if (!(b & 0x80)) break;
      b = next();
    }
    if (tag < 31) notes.push('tag-form');
  }
  // tag 0 universale = fine del contenuto indefinito: fuori da lì non è un elemento
  if (cls === 0 && tag === 0) throw new Asn1Error('eoc', start);

  const l = next();
  let length = l;
  let indefinite = false;
  if (l === 0x80) {
    if (!constructed) throw new Asn1Error('indefinite', start);
    indefinite = true;
    notes.push('indefinite');
    length = 0;
  } else if (l > 0x80) {
    const n = l & 0x7f;
    if (l === 0xff) throw new Asn1Error('length', start);
    length = 0;
    let firstByte = -1;
    for (let i = 0; i < n; i++) {
      const b = next();
      if (i === 0) firstByte = b;
      length = length * 256 + b;
      if (length > MAX_BYTES) throw new Asn1Error('truncated', start);
    }
    if (firstByte === 0 || length < 128) notes.push('length');
  }
  if (!indefinite && length > end - pos) throw new Asn1Error('truncated', start);
  const headerLength = pos - start;
  const node: Asn1Node = { offset: start, headerLength, length, cls, constructed, tag, indefinite, children: [], encapsulated: false, notes };
  if (cls === 0 && (tag === 16 || tag === 17) && !constructed) notes.push('primitive');

  if (indefinite) {
    for (;;) {
      if (end - pos < 2) throw new Asn1Error('truncated', pos);
      if (data[pos] === 0 && data[pos + 1] === 0) break;
      const [child, after] = element(s, pos, end, depth + 1);
      node.children.push(child);
      pos = after;
    }
    node.length = pos - start - headerLength;
    return [node, pos + 2];
  }

  const contentEnd = pos + length;
  if (constructed) {
    while (pos < contentEnd) {
      const [child, after] = element(s, pos, contentEnd, depth + 1);
      node.children.push(child);
      pos = after;
    }
  } else if (s.deep && cls === 0 && (tag === 3 || tag === 4)) {
    const inner = tag === 4 ? encapsulated(s, pos, contentEnd, depth, true) : data[pos] === 0 ? encapsulated(s, pos + 1, contentEnd, depth, false) : null;
    if (inner) {
      node.children = [inner];
      node.encapsulated = true;
    }
  }
  return [node, contentEnd];
}

function isStrict(n: Asn1Node): boolean {
  return !n.indefinite && !n.notes.length && n.children.every(isStrict);
}

/**
 * Prova a leggere il contenuto di una stringa come DER: solo se è un unico elemento universale ben formato che la
 * riempie tutta. Per i BIT STRING solo SEQUENCE o SET, altrimenti le chiavi grezze darebbero falsi positivi.
 */
function encapsulated(s: State, pos: number, end: number, depth: number, octet: boolean): Asn1Node | null {
  if (end - pos < 2) return null;
  const first = s.data[pos];
  const allowed = octet ? [0x30, 0x31, 0x03, 0x04, 0x06] : [0x30, 0x31];
  if (!allowed.includes(first)) return null;
  const before = s.count;
  try {
    const [node, after] = element(s, pos, end, depth + 1);
    if (after === end && isStrict(node) && (node.constructed || node.length > 0)) return node;
  } catch (e) {
    if (!(e instanceof Asn1Error)) throw e;
  }
  s.count = before;
  return null;
}

/** Legge tutti gli elementi di primo livello. Con `deep` apre anche il DER contenuto in OCTET STRING e BIT STRING. */
export function parse(data: Uint8Array, deep = true): Asn1Node[] {
  if (!data.length) throw new Asn1Error('empty');
  if (data.length > MAX_BYTES) throw new Asn1Error('too-large');
  const s: State = { data, deep, count: 0 };
  const out: Asn1Node[] = [];
  let pos = 0;
  while (pos < data.length) {
    const [node, after] = element(s, pos, data.length, 0);
    out.push(node);
    pos = after;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- valori

const UNIVERSAL = [
  'EOC', 'BOOLEAN', 'INTEGER', 'BIT STRING', 'OCTET STRING', 'NULL', 'OBJECT IDENTIFIER', 'ObjectDescriptor', 'EXTERNAL', 'REAL',
  'ENUMERATED', 'EMBEDDED PDV', 'UTF8String', 'RELATIVE-OID', 'TIME', 'RESERVED', 'SEQUENCE', 'SET', 'NumericString', 'PrintableString',
  'T61String', 'VideotexString', 'IA5String', 'UTCTime', 'GeneralizedTime', 'GraphicString', 'VisibleString', 'GeneralString',
  'UniversalString', 'CHARACTER STRING', 'BMPString',
];

export function tagName(n: Pick<Asn1Node, 'cls' | 'tag'>): string {
  if (n.cls === 0) return UNIVERSAL[n.tag] ?? `UNIVERSAL ${n.tag}`;
  return n.cls === 1 ? `[APPLICATION ${n.tag}]` : n.cls === 2 ? `[${n.tag}]` : `[PRIVATE ${n.tag}]`;
}

export function content(data: Uint8Array, n: Asn1Node): Uint8Array {
  const start = n.offset + n.headerLength;
  return data.subarray(start, start + n.length);
}

export function toHex(bytes: Uint8Array, max = Infinity): string {
  const shown = bytes.length > max ? bytes.subarray(0, max) : bytes;
  const parts: string[] = [];
  for (const b of shown) parts.push(b.toString(16).padStart(2, '0'));
  return parts.join(' ') + (bytes.length > max ? ' …' : '');
}

/** Archi di un OID in base 128; null se la codifica non è valida o un arco è smisurato. */
function subIds(bytes: Uint8Array): bigint[] | null {
  const out: bigint[] = [];
  let v = 0n;
  let started = false;
  for (const b of bytes) {
    if (!started && b === 0x80) return null;
    started = true;
    v = (v << 7n) | BigInt(b & 0x7f);
    if (v >> 128n) return null;
    if (!(b & 0x80)) {
      out.push(v);
      v = 0n;
      started = false;
    }
  }
  return out.length && !started ? out : null;
}

export function decodeOid(bytes: Uint8Array): string | null {
  const ids = subIds(bytes);
  if (!ids) return null;
  // il primo valore racchiude i primi due archi: 40·X + Y, con X al massimo 2
  const x = ids[0] < 40n ? 0n : ids[0] < 80n ? 1n : 2n;
  return [x, ids[0] - 40n * x, ...ids.slice(1)].join('.');
}

function decodeTime(text: string, utc: boolean): string | null {
  const m = (utc ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{4})$/ : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})?(\d{2})?(?:[.,](\d+))?(Z|[+-]\d{4})?$/).exec(text);
  if (!m) return null;
  // UTCTime: regola dei certificati (RFC 5280), da 50 in su è il Novecento
  const year = utc ? (Number(m[1]) >= 50 ? '19' : '20') + m[1] : m[1];
  const [month, day, hour, min = '00', sec = '00'] = m.slice(2, 7);
  const zone = m[utc ? 7 : 8] ?? '';
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day) || Number(hour) > 23 || Number(min) > 59 || Number(sec) > 60) return null;
  const frac = !utc && m[7] ? `.${m[7]}` : '';
  return `${year}-${month}-${day} ${hour}:${min}:${sec}${frac}${zone === 'Z' ? ' UTC' : zone ? ` ${zone}` : ''}`;
}

function decodeText(bytes: Uint8Array, tag: number): string | null {
  if (tag === 12) {
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      return null;
    }
  }
  if (tag === 30 || tag === 28) {
    const size = tag === 30 ? 2 : 4;
    if (bytes.length % size) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let out = '';
    for (let i = 0; i < bytes.length; i += size) {
      const code = size === 2 ? view.getUint16(i) : view.getUint32(i);
      if (code > 0x10ffff) return null;
      out += String.fromCodePoint(code);
    }
    return out;
  }
  // gli altri tipi sono a un byte: si leggono come Latin-1
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return out;
}

const STRING_TAGS = new Set([7, 12, 18, 19, 20, 21, 22, 25, 26, 27, 28, 30]);
const PREVIEW = 160;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Caratteri di controllo resi visibili, per non spezzare la riga. */
function visible(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

export interface Value {
  text: string;
  /** Il contenuto non rispetta le regole del tipo (si mostra in esadecimale). */
  invalid?: boolean;
}

/** Valore leggibile di un elemento primitivo (vuoto per i costruiti). */
export function describe(data: Uint8Array, n: Asn1Node, max = PREVIEW): Value {
  if (n.constructed) return { text: '' };
  const b = content(data, n);
  const hexMax = Math.ceil(max / 3);
  const hex = (): string => toHex(b, hexMax);
  const bad = (): Value => ({ text: hex(), invalid: true });

  if (n.cls !== 0) {
    // tipo implicito sconosciuto: se è tutto ASCII stampabile si mostra come testo
    if (b.length && b.every((c) => c >= 0x20 && c < 0x7f)) return { text: clip(decodeText(b, 22) as string, max) };
    return { text: hex() };
  }
  switch (n.tag) {
    case 1:
      return b.length === 1 ? { text: b[0] ? 'TRUE' : 'FALSE', invalid: b[0] !== 0 && b[0] !== 0xff } : bad();
    case 2:
    case 10: {
      if (!b.length) return bad();
      const redundant = b.length > 1 && ((b[0] === 0 && b[1] < 0x80) || (b[0] === 0xff && b[1] >= 0x80));
      // interi fino a 16 byte in decimale, più grandi (moduli, firme) in esadecimale
      if (b.length > 16) return { text: hex(), invalid: redundant };
      const v = BigInt(`0x${toHex(b).replaceAll(' ', '')}`);
      return { text: String(BigInt.asIntN(b.length * 8, v)), invalid: redundant };
    }
    case 3: {
      if (!b.length || b[0] > 7 || (b.length === 1 && b[0] !== 0)) return bad();
      const rest = b.subarray(1);
      return { text: `${b[0] ? `(${b[0]} unused) ` : ''}${toHex(rest, hexMax)}` };
    }
    case 5:
      return b.length ? bad() : { text: '' };
    case 6: {
      const oid = decodeOid(b);
      if (oid === null) return bad();
      const name = OID_NAMES.get(oid);
      return { text: name ? `${oid} (${name})` : oid };
    }
    case 13: {
      const ids = subIds(b);
      return ids ? { text: clip(ids.join('.'), max) } : bad();
    }
    case 23:
    case 24: {
      const text = decodeText(b, 22) as string;
      const time = decodeTime(text, n.tag === 23);
      return time === null ? bad() : { text: time };
    }
    default: {
      if (!STRING_TAGS.has(n.tag)) return { text: hex() };
      const text = decodeText(b, n.tag);
      return text === null ? bad() : { text: visible(clip(text, max)) };
    }
  }
}

// ---------------------------------------------------------------------------------------------- viste

export interface Row {
  node: Asn1Node;
  depth: number;
}

/** Albero in righe, saltando i figli dei nodi chiusi (identificati dall'offset). */
export function flatten(nodes: Asn1Node[], closed: ReadonlySet<number> = new Set(), depth = 0, out: Row[] = []): Row[] {
  for (const node of nodes) {
    out.push({ node, depth });
    if (node.children.length && !closed.has(node.offset)) flatten(node.children, closed, depth + 1, out);
  }
  return out;
}

/** Testo dell'intero albero, nello stile di `openssl asn1parse`. */
export function dump(data: Uint8Array, nodes: Asn1Node[]): string {
  return flatten(nodes)
    .map(({ node, depth }) => {
      const value = describe(data, node, 4000).text;
      const head = `${String(node.offset).padStart(6)}:d=${String(depth).padEnd(2)} hl=${node.headerLength} l=${node.indefinite ? 'inf' : String(node.length).padStart(4)}`;
      return `${head} ${node.constructed ? 'cons' : 'prim'}: ${'  '.repeat(depth)}${tagName(node)}${value ? ` : ${value}` : ''}`;
    })
    .join('\n');
}
