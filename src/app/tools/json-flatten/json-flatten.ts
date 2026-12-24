// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Appiattimento di un JSON in percorsi («a.b[0]») e ricostruzione, senza perdite: i caratteri del separatore, la barra
 * rovesciata e «[» che stanno dentro le chiavi si scrivono preceduti da «\».
 */
import { MAX_DEPTH } from '../json-patch-apply/json-patch-apply';

export const SEPARATORS = ['.', '/', '_', '__', ':'] as const;
export type Separator = (typeof SEPARATORS)[number];
/** Elementi degli array: `a[0]` oppure `a.0`. */
export type ArrayStyle = 'bracket' | 'dot';

export interface FlatOptions {
  separator: Separator;
  arrays: ArrayStyle;
}

export const MAX_ENTRIES = 50_000;
export const MAX_INDEX = 100_000;
/** Lunghezza complessiva dei percorsi (chiavi lunghissime ripetute a ogni foglia). */
export const MAX_PATH_CHARS = 5_000_000;

export type ErrorCode = 'root' | 'notObject' | 'path' | 'conflict' | 'tooMany' | 'index' | 'tooDeep';

export class FlatError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly path = '',
  ) {
    super(code);
  }
}

type Obj = Record<string, unknown>;
const isContainer = (v: unknown): v is object => v !== null && typeof v === 'object';
const INDEX = /^(?:0|[1-9]\d*)$/;

function escapeKey(key: string, { separator, arrays }: FlatOptions): string {
  let out = '';
  for (const c of key) out += c === '\\' || separator.includes(c) || (arrays === 'bracket' && c === '[') ? '\\' + c : c;
  // con gli indici «a.0», una chiave fatta di sole cifre va distinta da un indice
  return arrays === 'dot' && INDEX.test(key) ? '\\' + out : out;
}

/** Percorso → valore per ogni foglia; oggetti e array vuoti restano come valori. */
export function flatten(value: unknown, options: FlatOptions): Obj {
  if (!isContainer(value) || Object.keys(value).length === 0) throw new FlatError('root');
  const entries: [string, unknown][] = [];
  let chars = 0;
  const walk = (node: unknown, path: string, depth: number): void => {
    if (!isContainer(node) || Object.keys(node).length === 0) {
      chars += path.length;
      if (entries.length >= MAX_ENTRIES || chars > MAX_PATH_CHARS) throw new FlatError('tooMany');
      entries.push([path, node]);
      return;
    }
    if (depth >= MAX_DEPTH) throw new FlatError('tooDeep');
    if (Array.isArray(node)) {
      node.forEach((v, i) => {
        if (options.arrays === 'bracket') {
          // una chiave vuota alla radice sparirebbe davanti a «[»: la si segna con \e
          const base = depth === 1 && path === '' ? '\\e' : path;
          walk(v, `${base}[${i}]`, depth + 1);
        } else walk(v, depth === 0 ? String(i) : path + options.separator + i, depth + 1);
      });
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      const key = escapeKey(k, options);
      walk(v, depth === 0 ? key : path + options.separator + key, depth + 1);
    }
  };
  walk(value, '', 0);
  // fromEntries definisce le proprietà come dati: sicuro anche con una chiave "__proto__"
  return Object.fromEntries(entries);
}

type Segment = string | number;

/** Divide un percorso in chiavi (stringhe) e indici (numeri). */
export function parsePath(path: string, { separator, arrays }: FlatOptions): Segment[] {
  const bracket = arrays === 'bracket';
  const out: Segment[] = [];
  let i = 0;
  const index = (digits: string): number => {
    const n = Number(digits);
    if (n > MAX_INDEX) throw new FlatError('index', path);
    return n;
  };
  const readKey = (): void => {
    let key = '';
    let escaped = false;
    while (i < path.length && !path.startsWith(separator, i) && !(bracket && path[i] === '[')) {
      if (path[i] === '\\') {
        const next = path[i + 1];
        if (next === undefined) throw new FlatError('path', path);
        key += next === 'e' ? '' : next;
        escaped = true;
        i += 2;
      } else key += path[i++];
    }
    out.push(!bracket && !escaped && INDEX.test(key) ? index(key) : key);
  };
  if (!(bracket && path[0] === '[')) readKey();
  while (i < path.length) {
    if (bracket && path[i] === '[') {
      const end = path.indexOf(']', i);
      const digits = end < 0 ? '' : path.slice(i + 1, end);
      if (!INDEX.test(digits)) throw new FlatError('path', path);
      out.push(index(digits));
      i = end + 1;
    } else if (path.startsWith(separator, i)) {
      i += separator.length;
      readKey();
    } else throw new FlatError('path', path);
    if (out.length > MAX_DEPTH) throw new FlatError('tooDeep', path);
  }
  return out;
}

interface Node {
  array: boolean;
  children: Map<Segment, Node | Leaf>;
}
interface Leaf {
  value: unknown;
}
const isNode = (n: Node | Leaf): n is Node => 'children' in n;

/** Ricostruisce il JSON da un oggetto percorso → valore. */
export function unflatten(flat: unknown, options: FlatOptions): unknown {
  if (!isContainer(flat) || Array.isArray(flat)) throw new FlatError('notObject');
  const entries = Object.entries(flat);
  if (entries.length > MAX_ENTRIES) throw new FlatError('tooMany');
  if (!entries.length) return {};
  let root: Node | undefined;
  for (const [path, value] of entries) {
    const segments = parsePath(path, options);
    if (segments.length > MAX_DEPTH) throw new FlatError('tooDeep', path);
    root ??= { array: typeof segments[0] === 'number', children: new Map() };
    let node = root;
    segments.forEach((segment, i) => {
      // in un nodo stanno solo indici (array) o solo chiavi (oggetto)
      if (node.array !== (typeof segment === 'number')) throw new FlatError('conflict', path);
      const found = node.children.get(segment);
      if (i === segments.length - 1) {
        if (found) throw new FlatError('conflict', path);
        node.children.set(segment, { value });
      } else if (found) {
        if (!isNode(found)) throw new FlatError('conflict', path);
        node = found;
      } else {
        const next: Node = { array: typeof segments[i + 1] === 'number', children: new Map() };
        node.children.set(segment, next);
        node = next;
      }
    });
  }
  // i buchi degli array diventano null: il limite vale per tutti gli array insieme
  let slots = MAX_INDEX + MAX_ENTRIES;
  const build = (n: Node | Leaf): unknown => {
    if (!isNode(n)) return n.value;
    if (n.array) {
      let length = 0;
      for (const k of n.children.keys()) length = Math.max(length, (k as number) + 1);
      slots -= length;
      if (slots < 0) throw new FlatError('tooMany');
      const array = new Array<unknown>(length).fill(null);
      for (const [k, child] of n.children) array[k as number] = build(child);
      return array;
    }
    return Object.fromEntries([...n.children].map(([k, child]) => [k, build(child)]));
  };
  return build(root!);
}
