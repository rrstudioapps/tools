// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** JSON Patch (RFC 6902), JSON Pointer (RFC 6901) e JSON Merge Patch (RFC 7386): logica pura. */
import { parseJson } from '../json-formatter/json-tools';
import { explainJsonError, type JsonProblem } from '../json-formatter/json-error';

export const MAX_CHARS = 1_000_000;
export const MAX_DEPTH = 200;
export const MAX_OPS = 5000;
/** Valori complessivi ammessi nel documento (un `copy` ripetuto può raddoppiarlo a ogni passo). */
export const MAX_NODES = 1_000_000;

export type ErrorCode =
  | 'notArray' | 'tooManyOps' | 'notObject' | 'op' | 'path' | 'from' | 'value' | 'pointer'
  | 'missing' | 'index' | 'test' | 'intoItself' | 'removeRoot' | 'tooDeep' | 'tooBig';

export class PatchError extends Error {
  constructor(
    readonly code: ErrorCode,
    /** Numero dell'operazione (da 1), 0 se l'errore non riguarda una singola operazione. */
    readonly op = 0,
    readonly pointer = '',
  ) {
    super(code);
  }
}

export interface PatchOperation {
  op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test';
  path: string;
  from?: string;
  value?: unknown;
}

export type Read =
  | { ok: true; value: unknown; unsafeNumber: boolean }
  | { ok: false; error: 'empty' | 'tooLong' | 'tooDeep' }
  | { ok: false; error: 'syntax'; line: number | null; column: number | null; why: JsonProblem };

/** Vero se un numero scritto nel testo non sta esattamente in un numero JavaScript (verrebbe cambiato in silenzio). */
export function hasUnsafeNumber(text: string): boolean {
  const re = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const token = m[0];
    if (token[0] === '"') continue;
    const n = Number(token);
    if (!Number.isFinite(n) || (/^-?\d+$/.test(token) && !Number.isSafeInteger(n))) return true;
  }
  return false;
}

/** Vero se il valore ha più di `max` livelli annidati. */
function tooDeep(value: unknown, max = MAX_DEPTH): boolean {
  if (value === null || typeof value !== 'object') return false;
  if (max === 0) return true;
  return Object.values(value).some((v) => tooDeep(v, max - 1));
}

export function readJson(text: string): Read {
  if (text.trim() === '') return { ok: false, error: 'empty' };
  if (text.length > MAX_CHARS) return { ok: false, error: 'tooLong' };
  const p = parseJson(text);
  if (!p.ok) {
    const { line, column, position } = p.error;
    return { ok: false, error: 'syntax', line, column, why: explainJsonError(text, position) };
  }
  if (tooDeep(p.value)) return { ok: false, error: 'tooDeep' };
  return { ok: true, value: p.value, unsafeNumber: hasUnsafeNumber(text) };
}

type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Assegna una proprietà come dato: con `__proto__` l'assegnazione normale cambierebbe il prototipo. */
function put(o: Obj, key: string, value: unknown): void {
  Object.defineProperty(o, key, { value, writable: true, enumerable: true, configurable: true });
}

/** Copia profonda di un valore JSON, contando i valori copiati. */
function clone(value: unknown, budget: { left: number }, depth = 0): unknown {
  if (--budget.left < 0) throw new PatchError('tooBig');
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) throw new PatchError('tooDeep');
  if (Array.isArray(value)) return value.map((v) => clone(v, budget, depth + 1));
  const out: Obj = {};
  for (const [k, v] of Object.entries(value)) put(out, k, clone(v, budget, depth + 1));
  return out;
}

/** Uguaglianza JSON (RFC 6902 §4.6): l'ordine delle chiavi non conta, i tipi sì. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => has(b, k) && deepEqual(a[k], b[k]));
}

export function escapeToken(token: string): string {
  return token.replace(/~/g, '~0').replace(/\//g, '~1');
}

/** Segmenti di un JSON Pointer (RFC 6901); `null` se non è valido. */
export function parsePointer(pointer: string): string[] | null {
  if (pointer === '') return [];
  if (pointer[0] !== '/' || /~(?![01])/.test(pointer)) return null;
  // prima ~1 e poi ~0: così «~01» diventa «~1» e non «/»
  return pointer.slice(1).split('/').map((t) => t.replace(/~1/g, '/').replace(/~0/g, '~'));
}

const INDEX = /^(?:0|[1-9]\d*)$/;

function arrayIndex(token: string, max: number, op: number, pointer: string): number {
  if (!INDEX.test(token) || Number(token) > max) throw new PatchError('index', op, pointer);
  return Number(token);
}

/** Documento in modifica: la radice può essere sostituita. */
interface Doc {
  root: unknown;
}

function child(node: unknown, token: string, op: number, pointer: string): unknown {
  if (Array.isArray(node)) return node[arrayIndex(token, node.length - 1, op, pointer)];
  if (isObject(node) && has(node, token)) return node[token];
  throw new PatchError('missing', op, pointer);
}

function tokensOf(pointer: string, op: number): string[] {
  const tokens = parsePointer(pointer);
  if (!tokens) throw new PatchError('pointer', op, pointer);
  return tokens;
}

function get(doc: Doc, pointer: string, op: number): unknown {
  return tokensOf(pointer, op).reduce<unknown>((node, t) => child(node, t, op, pointer), doc.root);
}

/** Contenitore che ospita l'ultimo segmento del percorso. */
function parentOf(doc: Doc, tokens: string[], op: number, pointer: string): unknown[] | Obj {
  const parent = tokens.slice(0, -1).reduce<unknown>((node, t) => child(node, t, op, pointer), doc.root);
  if (Array.isArray(parent) || isObject(parent)) return parent;
  throw new PatchError('missing', op, pointer);
}

function add(doc: Doc, pointer: string, value: unknown, op: number): void {
  const tokens = tokensOf(pointer, op);
  if (!tokens.length) {
    doc.root = value;
    return;
  }
  const parent = parentOf(doc, tokens, op, pointer);
  const last = tokens[tokens.length - 1];
  if (Array.isArray(parent)) parent.splice(last === '-' ? parent.length : arrayIndex(last, parent.length, op, pointer), 0, value);
  else put(parent, last, value);
}

function remove(doc: Doc, pointer: string, op: number): unknown {
  const tokens = tokensOf(pointer, op);
  if (!tokens.length) throw new PatchError('removeRoot', op, pointer);
  const parent = parentOf(doc, tokens, op, pointer);
  const last = tokens[tokens.length - 1];
  const old = child(parent, last, op, pointer);
  if (Array.isArray(parent)) parent.splice(Number(last), 1);
  else delete parent[last];
  return old;
}

/** Sostituisce un valore esistente sul posto (le chiavi non cambiano ordine). */
function replace(doc: Doc, pointer: string, value: unknown, op: number): void {
  const tokens = tokensOf(pointer, op);
  if (!tokens.length) {
    doc.root = value;
    return;
  }
  const parent = parentOf(doc, tokens, op, pointer);
  const last = tokens[tokens.length - 1];
  child(parent, last, op, pointer);
  if (Array.isArray(parent)) parent[Number(last)] = value;
  else put(parent, last, value);
}

const OPS = ['add', 'remove', 'replace', 'move', 'copy', 'test'];

/** Controlla la forma di un'operazione; i membri sconosciuti si ignorano (RFC 6902 §4). */
function readOperation(raw: unknown, n: number): PatchOperation {
  if (!isObject(raw)) throw new PatchError('notObject', n);
  const { op, path, from, value } = raw;
  if (typeof op !== 'string' || !OPS.includes(op)) throw new PatchError('op', n);
  if (typeof path !== 'string') throw new PatchError('path', n);
  if ((op === 'move' || op === 'copy') && typeof from !== 'string') throw new PatchError('from', n);
  if ((op === 'add' || op === 'replace' || op === 'test') && !has(raw, 'value')) throw new PatchError('value', n);
  return { op: op as PatchOperation['op'], path, from: from as string, value };
}

/** Applica una JSON Patch a una copia del documento: o tutte le operazioni o nessuna (lancia `PatchError`). */
export function applyPatch(document: unknown, patch: unknown): unknown {
  if (!Array.isArray(patch)) throw new PatchError('notArray');
  if (patch.length > MAX_OPS) throw new PatchError('tooManyOps');
  const budget = { left: MAX_NODES };
  const doc: Doc = { root: clone(document, budget) };
  patch.forEach((raw, i) => {
    const n = i + 1;
    const o = readOperation(raw, n);
    switch (o.op) {
      case 'add':
        add(doc, o.path, clone(o.value, budget), n);
        break;
      case 'remove':
        remove(doc, o.path, n);
        break;
      case 'replace':
        replace(doc, o.path, clone(o.value, budget), n);
        break;
      case 'move': {
        const from = o.from!;
        get(doc, from, n);
        if (o.path === from) break;
        if (o.path.startsWith(from + '/')) throw new PatchError('intoItself', n, o.path);
        add(doc, o.path, remove(doc, from, n), n);
        break;
      }
      case 'copy':
        add(doc, o.path, clone(get(doc, o.from!, n), budget), n);
        break;
      case 'test':
        if (!deepEqual(get(doc, o.path, n), o.value)) throw new PatchError('test', n, o.path);
        break;
    }
  });
  // add e move possono annidare oltre il limite: la copia finale lo ricontrolla
  return clone(doc.root, { left: MAX_NODES });
}

/** Algoritmo MergePatch di RFC 7386 §2 (non modifica gli argomenti). */
export function applyMergePatch(target: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;
  const out: Obj = {};
  if (isObject(target)) for (const [k, v] of Object.entries(target)) put(out, k, v);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else put(out, k, applyMergePatch(has(out, k) ? out[k] : undefined, v));
  }
  return out;
}

/** JSON Patch che trasforma `a` in `b`. Gli array si confrontano posizione per posizione. */
export function generatePatch(a: unknown, b: unknown): PatchOperation[] {
  const ops: PatchOperation[] = [];
  const walk = (x: unknown, y: unknown, path: string): void => {
    if (deepEqual(x, y)) return;
    if (Array.isArray(x) && Array.isArray(y)) {
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i++) walk(x[i], y[i], `${path}/${i}`);
      for (let i = n; i < y.length; i++) ops.push({ op: 'add', path: `${path}/-`, value: y[i] });
      // dall'ultimo, così gli indici precedenti restano validi
      for (let i = x.length - 1; i >= n; i--) ops.push({ op: 'remove', path: `${path}/${i}` });
    } else if (isObject(x) && isObject(y)) {
      for (const k of Object.keys(x)) {
        if (has(y, k)) walk(x[k], y[k], `${path}/${escapeToken(k)}`);
        else ops.push({ op: 'remove', path: `${path}/${escapeToken(k)}` });
      }
      for (const k of Object.keys(y)) if (!has(x, k)) ops.push({ op: 'add', path: `${path}/${escapeToken(k)}`, value: y[k] });
    } else ops.push({ op: 'replace', path, value: y });
  };
  walk(a, b, '');
  return ops;
}

/**
 * Merge Patch che trasforma `a` in `b`. `exact` è falso quando non esiste: nel Merge Patch `null` significa «togli», quindi
 * un valore `null` da aggiungere o modificare in un oggetto non si può esprimere.
 */
export function generateMergePatch(a: unknown, b: unknown): { patch: unknown; exact: boolean } {
  const diff = (x: unknown, y: unknown): unknown => {
    if (!isObject(x) || !isObject(y)) return y;
    const out: Obj = {};
    for (const k of Object.keys(x)) if (!has(y, k)) put(out, k, null);
    for (const [k, v] of Object.entries(y)) {
      if (!has(x, k)) put(out, k, v);
      else if (!deepEqual(x[k], v)) put(out, k, diff(x[k], v));
    }
    return out;
  };
  const patch = diff(a, b);
  return { patch, exact: deepEqual(applyMergePatch(a, patch), b) };
}
