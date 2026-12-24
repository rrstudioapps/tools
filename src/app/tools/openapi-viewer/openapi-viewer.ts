// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseInput } from '../yaml-json-converter/convert';

/**
 * Lettura di OpenAPI 3.0/3.1 e Swagger 2.0: logica pura. Il documento è di terzi, quindi:
 * le chiavi si leggono solo se proprie dell'oggetto, ogni visita ha un tetto (riferimenti ricorsivi, alias YAML)
 * e i `$ref` remoti si elencano senza mai scaricarli.
 */

export const MAX_CHARS = 5_000_000;
export const MAX_OPERATIONS = 2000;
export const MAX_ROWS = 300;
const MAX_DEPTH = 10;
const MAX_STEPS = 4000;
export const MAX_EXAMPLE_CHARS = 20_000;

export type Obj = Record<string, unknown>;

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Valore di una chiave propria (mai dal prototipo). */
export const own = (o: unknown, key: string): unknown => (isObj(o) && Object.hasOwn(o, key) ? o[key] : undefined);
const str = (o: unknown, key: string): string => {
  const v = own(o, key);
  return typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
};
const arr = (o: unknown, key: string): unknown[] => {
  const v = own(o, key);
  return Array.isArray(v) ? v : [];
};
const entries = (o: unknown): [string, unknown][] => (isObj(o) ? Object.entries(o) : []);
const setOwn = (o: Obj, key: string, value: unknown): void => {
  Object.defineProperty(o, key, { value, enumerable: true, writable: true, configurable: true });
};

// ---------- lettura ----------

export type SpecError =
  | { code: 'empty' | 'tooBig' | 'notSpec' }
  | { code: 'syntax'; message: string; line?: number; column?: number };

export interface Spec {
  doc: Obj;
  swagger: boolean;
  /** Versione dichiarata (`openapi` o `swagger`). */
  version: string;
}

export function parseSpec(text: string): { ok: true; spec: Spec } | { ok: false; error: SpecError } {
  const clean = text.replace(/^\ufeff/, '');
  if (!clean.trim()) return { ok: false, error: { code: 'empty' } };
  if (clean.length > MAX_CHARS) return { ok: false, error: { code: 'tooBig' } };
  // JSON.parse è molto più veloce del lettore YAML sui documenti grandi
  const json = /^\s*\{/.test(clean) ? parseInput(clean, 'json') : null;
  const result = json?.ok ? json : parseInput(clean, 'yaml');
  if (!result.ok) {
    const e = (json && !json.ok ? json : result).error;
    return { ok: false, error: { code: 'syntax', message: e.message, line: e.line, column: e.column } };
  }
  const doc = result.value;
  const openapi = str(doc, 'openapi');
  const swagger = str(doc, 'swagger');
  if (isObj(doc) && /^3\./.test(openapi)) return { ok: true, spec: { doc, swagger: false, version: openapi } };
  // `swagger: 2.0` senza virgolette in YAML arriva come numero 2
  if (isObj(doc) && (swagger === '2.0' || swagger === '2')) return { ok: true, spec: { doc, swagger: true, version: '2.0' } };
  // un testo che comincia con `{` e non è JSON valido può passare come YAML: l'errore utile è quello del JSON
  if (json && !json.ok) return { ok: false, error: { code: 'syntax', message: json.error.message, line: json.error.line, column: json.error.column } };
  return { ok: false, error: { code: 'notSpec' } };
}

// ---------- riferimenti ----------

/** Segue un puntatore JSON locale (`#/components/schemas/X`); undefined se non esiste. */
export function lookupRef(doc: unknown, ref: string): unknown {
  if (ref === '#') return doc;
  if (!ref.startsWith('#/')) return undefined;
  let node: unknown = doc;
  for (const raw of ref.slice(2).split('/')) {
    let token = raw;
    try {
      token = decodeURIComponent(raw);
    } catch {
      /* un % isolato resta com'è */
    }
    token = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (Array.isArray(node)) node = /^(0|[1-9]\d*)$/.test(token) ? node[Number(token)] : undefined;
    else node = own(node, token);
    if (node === undefined) return undefined;
  }
  return node;
}

export const refName = (ref: string): string => {
  const last = ref.split('/').pop() ?? ref;
  return last.replace(/~1/g, '/').replace(/~0/g, '~') || ref;
};

export type RefProblem = 'remote' | 'missing' | 'circular';
export interface Resolved {
  value: Obj;
  /** Ultimo `$ref` attraversato. */
  ref?: string;
  problem?: RefProblem;
}

/** Segue la catena di `$ref` di un nodo, fermandosi su riferimenti remoti, mancanti o circolari. */
export function deref(doc: unknown, node: unknown): Resolved {
  const seen = new Set<string>();
  let current = node;
  let ref: string | undefined;
  for (;;) {
    const next = own(current, '$ref');
    if (typeof next !== 'string') return { value: isObj(current) ? current : {}, ref };
    ref = next;
    if (!next.startsWith('#')) return { value: {}, ref, problem: 'remote' };
    if (seen.has(next)) return { value: {}, ref, problem: 'circular' };
    seen.add(next);
    current = lookupRef(doc, next);
    if (current === undefined) return { value: {}, ref, problem: 'missing' };
  }
}

/** Tutti i `$ref` non risolvibili del documento: remoti (non scaricati) e locali inesistenti. */
export function findRefs(doc: unknown): { remote: string[]; missing: string[] } {
  const remote = new Set<string>();
  const missing = new Set<string>();
  const seen = new Set<object>();
  const stack: unknown[] = [doc];
  while (stack.length) {
    const node = stack.pop();
    if (typeof node !== 'object' || node === null || seen.has(node)) continue;
    seen.add(node);
    const ref = own(node, '$ref');
    if (typeof ref === 'string') {
      if (!ref.startsWith('#')) remote.add(ref);
      else if (ref.startsWith('#/') && lookupRef(doc, ref) === undefined) missing.add(ref);
    }
    for (const child of Object.values(node)) stack.push(child);
  }
  return { remote: [...remote].sort(), missing: [...missing].sort() };
}

// ---------- schemi ----------

const typesOf = (s: Obj): string[] => {
  const t = own(s, 'type');
  return typeof t === 'string' ? [t] : Array.isArray(t) ? t.filter((x): x is string => typeof x === 'string') : [];
};

/** Nome breve del tipo: `Pet[]`, `string (date)`, `integer | null`, `Cat | Dog`. */
export function typeLabel(doc: unknown, schema: unknown, depth = 0): string {
  const ref = own(schema, '$ref');
  if (typeof ref === 'string') return refName(ref);
  if (schema === false) return 'never';
  if (!isObj(schema) || depth > 4) return 'any';
  for (const [key, joiner] of [['oneOf', ' | '], ['anyOf', ' | '], ['allOf', ' & ']] as const) {
    const parts = arr(schema, key);
    if (parts.length) return parts.slice(0, 6).map((p) => typeLabel(doc, p, depth + 1)).join(joiner);
  }
  const types = typesOf(schema);
  if (!types.length) {
    if (isObj(own(schema, 'properties')) || isObj(own(schema, 'additionalProperties'))) types.push('object');
    else if (own(schema, 'items') !== undefined) types.push('array');
  }
  if (own(schema, 'nullable') === true || own(schema, 'x-nullable') === true) types.push('null');
  const format = str(schema, 'format');
  return (
    types
      .map((t) => (t === 'array' ? `${typeLabel(doc, own(schema, 'items'), depth + 1)}[]` : format && t !== 'null' ? `${t} (${format})` : t))
      .join(' | ') || 'any'
  );
}

const show = (v: unknown): string => {
  try {
    return (JSON.stringify(v) ?? String(v)).slice(0, 200);
  } catch {
    return '…';
  }
};

const CONSTRAINTS = [
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'minLength', 'maxLength', 'pattern',
  'minItems', 'maxItems', 'uniqueItems', 'minProperties', 'maxProperties',
];

/** Vincoli dello schema come coppie `nome: valore` (nomi dello standard, non tradotti). */
export function constraints(schema: unknown): string {
  if (!isObj(schema)) return '';
  const out: string[] = [];
  const list = arr(schema, 'enum');
  if (list.length) out.push(`enum: ${list.slice(0, 30).map(show).join(', ')}${list.length > 30 ? ', …' : ''}`);
  for (const k of ['const', 'default', ...CONSTRAINTS]) if (own(schema, k) !== undefined) out.push(`${k}: ${show(own(schema, k))}`);
  for (const k of ['readOnly', 'writeOnly', 'deprecated']) if (own(schema, k) === true) out.push(k);
  return out.join(' · ');
}

export interface SchemaRow {
  depth: number;
  /** '' = lo schema stesso. */
  name: string;
  /** `variant`: alternativa n di oneOf/anyOf (nel nome). */
  kind: 'property' | 'variant' | 'extra' | 'root' | 'items';
  type: string;
  required: boolean;
  description: string;
  constraints: string;
  note: RefProblem | 'deep' | '';
}

export interface SchemaTable {
  rows: SchemaRow[];
  truncated: boolean;
}

/** Schema srotolato in righe rientrate; i riferimenti già aperti più in alto si segnano come ricorsivi. */
export function schemaRows(doc: unknown, schema: unknown, maxRows = MAX_ROWS): SchemaTable {
  const rows: SchemaRow[] = [];
  const open = new Set<unknown>();
  let steps = 0;
  let truncated = false;
  const full = (): boolean => {
    if (rows.length < maxRows && ++steps < MAX_STEPS) return false;
    truncated = true;
    return true;
  };

  const visit = (node: unknown, depth: number, name: string, kind: SchemaRow['kind'], required: boolean): void => {
    if (full()) return;
    const r = deref(doc, node);
    const row: SchemaRow = {
      depth, name, kind, required,
      type: typeLabel(doc, node),
      description: str(node, 'description') || str(r.value, 'description'),
      constraints: constraints(r.value),
      note: r.problem ?? '',
    };
    rows.push(row);
    if (r.problem) return;
    if (open.has(r.value)) row.note = 'circular';
    else if (depth >= MAX_DEPTH) row.note = 'deep';
    else children(r.value, node, depth + 1);
  };

  /** Figli di uno schema già risolto; `node` può portare chiavi accanto a `$ref` (OpenAPI 3.1). */
  const children = (s: Obj, node: unknown, depth: number): void => {
    if (full() || open.has(s) || depth > MAX_DEPTH + 1) return;
    open.add(s);
    const sources = node !== s && isObj(node) ? [s, node] : [s];
    for (const src of sources) {
      for (const part of arr(src, 'allOf')) {
        const r = deref(doc, part);
        if (r.problem || open.has(r.value)) visit(part, depth, '', 'root', false);
        else children(r.value, part, depth);
      }
      const required = new Set(arr(src, 'required'));
      for (const [k, v] of entries(own(src, 'properties'))) {
        if (truncated) break;
        visit(v, depth, k, 'property', required.has(k));
      }
      for (const key of ['oneOf', 'anyOf']) {
        arr(src, key).slice(0, 50).forEach((v, i) => visit(v, depth, String(i + 1), 'variant', false));
      }
      const extra = own(src, 'additionalProperties');
      if (isObj(extra)) visit(extra, depth, '', 'extra', false);
      const items = own(src, 'items');
      if (items !== undefined) {
        const r = deref(doc, items);
        const nested = ['properties', 'allOf', 'oneOf', 'anyOf', 'items', 'additionalProperties'].some((k) => own(r.value, k) !== undefined);
        // il tipo dice già «X[]»: degli elementi si mostrano direttamente i campi; una riga a parte serve solo
        // per ricorsioni, riferimenti rotti e vincoli degli elementi semplici (es. enum)
        if (r.problem || open.has(r.value) || (!nested && constraints(r.value))) visit(items, depth, '', 'items', false);
        else children(r.value, items, depth);
      }
    }
    open.delete(s);
  };

  visit(schema, 0, '', 'root', false);
  return { rows, truncated };
}

// ---------- esempi ----------

const FORMATS: Record<string, string> = {
  'date-time': '2024-01-01T00:00:00Z', date: '2024-01-01', time: '00:00:00Z', email: 'user@example.com',
  uuid: '00000000-0000-0000-0000-000000000000', uri: 'https://example.com', url: 'https://example.com',
  hostname: 'example.com', ipv4: '192.0.2.1', ipv6: '2001:db8::1', byte: 'aGVsbG8=', binary: '<binary>', password: '<PASSWORD>',
};

export type Direction = 'request' | 'response';

/**
 * Esempio generato da uno schema: prima quelli scritti nel documento (example, default, const, enum),
 * poi un valore di riempimento per tipo. In richiesta si saltano i campi readOnly, in risposta i writeOnly.
 */
export function example(doc: unknown, schema: unknown, direction: Direction = 'response'): unknown {
  const open = new Set<unknown>();
  let steps = 0;

  /** undefined = da omettere (ricorsione, limite, riferimento non risolvibile). */
  const make = (node: unknown, depth: number): unknown => {
    if (++steps > MAX_STEPS || depth > MAX_DEPTH) return undefined;
    if (own(node, 'example') !== undefined) return own(node, 'example');
    const r = deref(doc, node);
    if (r.problem) return undefined;
    const s = r.value;
    if (own(s, 'example') !== undefined) return own(s, 'example');
    if (arr(s, 'examples').length) return arr(s, 'examples')[0];
    for (const k of ['default', 'const']) if (own(s, k) !== undefined) return own(s, k);
    if (arr(s, 'enum').length) return arr(s, 'enum')[0];
    if (open.has(s)) return undefined;
    open.add(s);
    const value = byType(s, depth);
    open.delete(s);
    return value;
  };

  const byType = (s: Obj, depth: number): unknown => {
    const all = arr(s, 'allOf');
    const props = own(s, 'properties');
    if (all.length) {
      const merged: Obj = {};
      let single: unknown;
      for (const part of [...all, ...(isObj(props) ? [{ type: 'object', properties: props }] : [])]) {
        const v = make(part, depth + 1);
        if (isObj(v)) for (const [k, x] of Object.entries(v)) setOwn(merged, k, x);
        else if (v !== undefined) single = v;
      }
      return single !== undefined && !Object.keys(merged).length ? single : merged;
    }
    for (const key of ['oneOf', 'anyOf']) {
      // l'alternativa «null» di 3.1 si salta se ce n'è un'altra
      const parts = arr(s, key);
      if (parts.length) return make(parts.find((p) => own(p, 'type') !== 'null') ?? parts[0], depth + 1);
    }
    const type = typesOf(s).find((t) => t !== 'null') ?? (isObj(props) || isObj(own(s, 'additionalProperties')) ? 'object' : own(s, 'items') !== undefined ? 'array' : '');
    switch (type) {
      case 'object': {
        const out: Obj = {};
        for (const [k, v] of entries(props)) {
          if (steps > MAX_STEPS) break;
          const target = deref(doc, v).value;
          if (own(target, direction === 'request' ? 'readOnly' : 'writeOnly') === true) continue;
          const x = make(v, depth + 1);
          if (x !== undefined) setOwn(out, k, x);
        }
        const extra = own(s, 'additionalProperties');
        if (!Object.keys(out).length && isObj(extra)) {
          const x = make(extra, depth + 1);
          if (x !== undefined) setOwn(out, 'key', x);
        }
        return out;
      }
      case 'array': {
        const x = make(own(s, 'items'), depth + 1);
        return x === undefined ? [] : [x];
      }
      case 'string':
      case 'file': {
        const format = str(s, 'format');
        return Object.hasOwn(FORMATS, format) ? FORMATS[format] : 'string';
      }
      case 'integer':
      case 'number': {
        const min = own(s, 'minimum');
        return typeof min === 'number' ? min : 0;
      }
      case 'boolean':
        return true;
      default:
        return null;
    }
  };

  return make(schema, 0) ?? null;
}

/** JSON leggibile e limitato; una struttura circolare (alias YAML) non fa saltare la pagina. */
export function pretty(value: unknown): string {
  try {
    const out = typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? '');
    return out.length > MAX_EXAMPLE_CHARS ? out.slice(0, MAX_EXAMPLE_CHARS) + '\n…' : out;
  } catch {
    return '…';
  }
}

// ---------- operazioni ----------

export const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

export interface Operation {
  key: string;
  method: string;
  path: string;
  webhook: boolean;
  summary: string;
  description: string;
  operationId: string;
  deprecated: boolean;
  tags: string[];
  node: Obj;
  item: Obj;
}

export function operations(spec: Spec): { list: Operation[]; truncated: boolean } {
  const list: Operation[] = [];
  for (const [section, webhook] of [['paths', false], ['webhooks', true]] as const) {
    for (const [path, rawItem] of entries(own(spec.doc, section))) {
      if (path.startsWith('x-')) continue;
      const item = deref(spec.doc, rawItem).value;
      for (const method of METHODS) {
        const node = own(item, method);
        if (!isObj(node)) continue;
        if (list.length >= MAX_OPERATIONS) return { list, truncated: true };
        list.push({
          key: `${webhook ? 'w' : 'p'} ${method} ${path}`,
          method: method.toUpperCase(),
          path,
          webhook,
          summary: str(node, 'summary'),
          description: str(node, 'description'),
          operationId: str(node, 'operationId'),
          deprecated: own(node, 'deprecated') === true,
          tags: [...new Set(arr(node, 'tags').filter((t): t is string => typeof t === 'string' && t !== ''))],
          node,
          item,
        });
      }
    }
  }
  return { list, truncated: false };
}

export function searchOperations(list: readonly Operation[], query: string): Operation[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...list];
  return list.filter((op) => {
    const hay = [op.method, op.path, op.summary, op.operationId, op.description, ...op.tags].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export interface TagGroup {
  /** '' = senza tag. */
  tag: string;
  description: string;
  operations: Operation[];
}

/** Gruppi nell'ordine della lista `tags` del documento, poi di comparsa; chi non ha tag sta in fondo. */
export function groupByTag(spec: Spec, list: readonly Operation[]): TagGroup[] {
  const groups = new Map<string, TagGroup>();
  for (const t of arr(spec.doc, 'tags')) {
    const name = str(t, 'name');
    if (name) groups.set(name, { tag: name, description: str(t, 'description'), operations: [] });
  }
  const untagged: TagGroup = { tag: '', description: '', operations: [] };
  for (const op of list) {
    if (!op.tags.length) untagged.operations.push(op);
    for (const tag of op.tags) {
      let g = groups.get(tag);
      if (!g) groups.set(tag, (g = { tag, description: '', operations: [] }));
      g.operations.push(op);
    }
  }
  return [...groups.values(), untagged].filter((g) => g.operations.length);
}

export interface Param {
  name: string;
  in: string;
  required: boolean;
  deprecated: boolean;
  description: string;
  type: string;
  constraints: string;
  schema: unknown;
  /** Valore scritto nel documento (example, default, primo enum), se c'è. */
  sample: unknown;
}

export interface Body {
  mime: string;
  schema: unknown;
  example: unknown;
}

export interface ResponseInfo {
  status: string;
  description: string;
  bodies: Body[];
  headers: string[];
}

export interface OperationDetail {
  params: Param[];
  body: { required: boolean; description: string; bodies: Body[] } | null;
  responses: ResponseInfo[];
}

function sampleOf(doc: unknown, p: Obj, schema: unknown): unknown {
  for (const k of ['example', 'x-example']) if (own(p, k) !== undefined) return own(p, k);
  const first = entries(own(p, 'examples'))[0];
  if (first) return own(deref(doc, first[1]).value, 'value');
  const s = deref(doc, schema).value;
  for (const k of ['example', 'default', 'const']) if (own(s, k) !== undefined) return own(s, k);
  return arr(s, 'enum')[0];
}

/** Parametri del percorso e dell'operazione: a pari `in` + `name` vince l'operazione. */
function rawParams(doc: unknown, op: Operation): Obj[] {
  const map = new Map<string, Obj>();
  for (const raw of [...arr(op.item, 'parameters'), ...arr(op.node, 'parameters')]) {
    const r = deref(doc, raw);
    const name = str(r.value, 'name') || (r.ref ? refName(r.ref) : '');
    if (name) map.set(`${str(r.value, 'in')}\n${name}`, str(r.value, 'name') ? r.value : { name, in: '', description: r.ref });
  }
  return [...map.values()];
}

function mediaExample(doc: unknown, media: Obj): unknown {
  if (own(media, 'example') !== undefined) return own(media, 'example');
  const first = entries(own(media, 'examples'))[0];
  if (!first) return undefined;
  return own(deref(doc, first[1]).value, 'value');
}

function contentBodies(doc: unknown, content: unknown, direction: Direction): Body[] {
  return entries(content)
    .slice(0, 10)
    .map(([mime, raw]) => {
      const media = isObj(raw) ? raw : {};
      const schema = own(media, 'schema');
      const written = mediaExample(doc, media);
      return { mime, schema, example: written ?? (schema === undefined ? undefined : example(doc, schema, direction)) };
    });
}

const mimes = (spec: Spec, op: Operation, key: 'consumes' | 'produces'): string[] => {
  const list = (arr(op.node, key).length ? arr(op.node, key) : arr(spec.doc, key)).filter((m): m is string => typeof m === 'string');
  return list.length ? list : ['application/json'];
};

export function operationDetail(spec: Spec, op: Operation): OperationDetail {
  const { doc, swagger } = spec;
  const raw = rawParams(doc, op);
  const params: Param[] = raw
    .filter((p) => !swagger || (str(p, 'in') !== 'body' && str(p, 'in') !== 'formData'))
    .map((p) => {
      // Swagger 2 mette tipo e vincoli sul parametro stesso; in 3.x c'è `schema` (o `content`)
      const media = entries(own(p, 'content'))[0];
      const schema = swagger ? p : (own(p, 'schema') ?? own(media?.[1], 'schema'));
      return {
        name: str(p, 'name'),
        in: str(p, 'in'),
        required: own(p, 'required') === true,
        deprecated: own(p, 'deprecated') === true,
        description: str(p, 'description'),
        type: schema === undefined ? '' : typeLabel(doc, schema),
        constraints: schema === undefined ? '' : constraints(deref(doc, schema).value),
        schema,
        sample: sampleOf(doc, p, schema),
      };
    });

  let body: OperationDetail['body'] = null;
  if (swagger) {
    const inBody = raw.find((p) => str(p, 'in') === 'body');
    const form = raw.filter((p) => str(p, 'in') === 'formData');
    if (inBody) {
      const schema = own(inBody, 'schema');
      const sample = example(doc, schema, 'request');
      body = {
        required: own(inBody, 'required') === true,
        description: str(inBody, 'description'),
        bodies: mimes(spec, op, 'consumes').slice(0, 1).map((mime) => ({ mime, schema, example: sample })),
      };
    } else if (form.length) {
      const properties: Obj = {};
      for (const p of form) setOwn(properties, str(p, 'name'), p);
      const schema: Obj = { type: 'object', properties, required: form.filter((p) => own(p, 'required') === true).map((p) => str(p, 'name')) };
      // nei parametri `required` è un booleano, non un elenco: non va letto come vincolo dello schema figlio
      const consumes = mimes(spec, op, 'consumes');
      const mime = consumes.find((m) => /form/.test(m)) ?? (form.some((p) => str(p, 'type') === 'file') ? 'multipart/form-data' : 'application/x-www-form-urlencoded');
      body = { required: schema['required'] !== undefined && (schema['required'] as unknown[]).length > 0, description: '', bodies: [{ mime, schema, example: example(doc, schema, 'request') }] };
    }
  } else if (own(op.node, 'requestBody') !== undefined) {
    const r = deref(doc, own(op.node, 'requestBody'));
    body = {
      required: own(r.value, 'required') === true,
      description: str(r.value, 'description') || (r.problem ? (r.ref ?? '') : ''),
      bodies: contentBodies(doc, own(r.value, 'content'), 'request'),
    };
  }

  const responses: ResponseInfo[] = entries(own(op.node, 'responses'))
    .filter(([status]) => !status.startsWith('x-'))
    .map(([status, rawResponse]) => {
      const r = deref(doc, rawResponse);
      let bodies: Body[] = [];
      if (!swagger) bodies = contentBodies(doc, own(r.value, 'content'), 'response');
      else if (own(r.value, 'schema') !== undefined) {
        const schema = own(r.value, 'schema');
        bodies = mimes(spec, op, 'produces').slice(0, 1).map((mime) => ({
          mime,
          schema,
          example: own(own(r.value, 'examples'), mime) ?? example(doc, schema),
        }));
      }
      return {
        status,
        description: str(r.value, 'description') || (r.problem ? (r.ref ?? '') : ''),
        bodies,
        headers: entries(own(r.value, 'headers')).map(([name]) => name),
      };
    });

  return { params, body, responses };
}

// ---------- server e curl ----------

/** Indirizzi di base dichiarati, con le variabili sostituite dal loro valore predefinito. */
export function servers(spec: Spec): string[] {
  const { doc } = spec;
  if (spec.swagger) {
    const host = str(doc, 'host');
    const base = str(doc, 'basePath');
    if (!host) return base ? [base] : [];
    const schemes = arr(doc, 'schemes').filter((s): s is string => s === 'http' || s === 'https');
    return (schemes.length ? schemes : ['https']).map((s) => `${s}://${host}${base}`);
  }
  return arr(doc, 'servers')
    .map((server) => str(server, 'url').replace(/\{([^{}]+)\}/g, (all, name: string) => str(own(own(server, 'variables'), name), 'default') || all))
    .filter(Boolean);
}

/** Argomento per la shell POSIX fra apici singoli. */
export const shellQuote = (s: string): string => `'${s.replaceAll('\u0000', '').replaceAll("'", "'\\''")}'`;

/** Solo http(s): un indirizzo `file:` del documento farebbe leggere a curl un file di chi lo esegue. */
export function baseUrl(server: string): string {
  const s = server.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(s)) return s;
  return 'https://example.com' + (s.startsWith('/') && !s.startsWith('//') ? s : '');
}

/** Un surrogato isolato farebbe fallire `encodeURIComponent`. */
const wellFormed = (s: string): string => s.replace(/\p{Surrogate}/gu, '\ufffd');
const scalar = (v: unknown): string => (typeof v === 'object' && v !== null ? show(v) : String(v ?? ''));
const headerName = (s: string): string => s.replace(/[^A-Za-z0-9!#$%&*+.^_|~-]/g, '');
const oneLine = (s: string): string => s.replace(/[\r\n\u0000]+/g, ' ');

/** Comando curl di esempio. I segreti sono sempre segnaposto, mai presi dal documento. */
export function curlCommand(spec: Spec, op: Operation, detail: OperationDetail, server: string): string {
  const { doc } = spec;
  const headers: string[] = [];
  const query: string[] = [];
  const cookies: string[] = [];
  const data: string[] = [];
  let user = '';
  let path = op.webhook ? '' : op.path;

  const valueOf = (p: Param): string => (p.sample !== undefined ? scalar(p.sample) : `<${p.name}>`);
  const enc = (s: string): string => (/^<[^<>]*>$/.test(s) ? s : encodeURIComponent(wellFormed(s)));

  for (const p of detail.params) {
    if (p.in === 'path') path = path.replaceAll(`{${p.name}}`, () => enc(valueOf(p)));
    else if (!p.required) continue;
    else if (p.in === 'query') query.push(`${enc(p.name)}=${enc(valueOf(p))}`);
    else if (p.in === 'header' && headerName(p.name)) headers.push(`${headerName(p.name)}: ${oneLine(valueOf(p))}`);
    else if (p.in === 'cookie') cookies.push(`${headerName(p.name)}=${enc(valueOf(p))}`);
  }

  // del primo requisito di sicurezza si aggiungono tutti gli schemi richiesti insieme
  const security = own(op.node, 'security') !== undefined ? arr(op.node, 'security') : arr(doc, 'security');
  const schemes = spec.swagger ? own(doc, 'securityDefinitions') : own(own(doc, 'components'), 'securitySchemes');
  for (const [name] of entries(security[0])) {
    const scheme = deref(doc, own(schemes, name)).value;
    const type = str(scheme, 'type');
    const http = str(scheme, 'scheme').toLowerCase();
    if (type === 'basic' || (type === 'http' && http === 'basic')) user = '<USER>:<PASSWORD>';
    else if (type === 'oauth2' || type === 'openIdConnect' || (type === 'http' && http === 'bearer')) headers.push('Authorization: Bearer <TOKEN>');
    else if (type === 'apiKey') {
      const key = str(scheme, 'name');
      const where = str(scheme, 'in');
      if (where === 'query') query.push(`${enc(key)}=<API_KEY>`);
      else if (where === 'cookie') cookies.push(`${headerName(key)}=<API_KEY>`);
      else if (headerName(key)) headers.push(`${headerName(key)}: <API_KEY>`);
    }
  }

  const body = detail.body?.bodies.find((b) => /json/i.test(b.mime)) ?? detail.body?.bodies[0];
  if (body) {
    const fields = isObj(body.example) ? Object.entries(body.example) : [];
    if (/^multipart\//i.test(body.mime)) {
      const props = own(deref(doc, body.schema).value, 'properties');
      for (const [k, v] of fields) {
        const field = k.replace(/[=\r\n]/g, '_');
        const p = deref(doc, own(props, k)).value;
        const file = str(p, 'format') === 'binary' || str(p, 'type') === 'file' || str(p, 'contentEncoding') !== '';
        // --form-string non interpreta «@» e «<» all'inizio del valore
        data.push(file ? `-F ${shellQuote(`${field.replace(/["';]/g, '_')}=@FILE`)}` : `--form-string ${shellQuote(`${field}=${scalar(v)}`)}`);
      }
    } else {
      headers.push(`Content-Type: ${oneLine(body.mime.includes('*') ? 'application/json' : body.mime)}`);
      if (/x-www-form-urlencoded/i.test(body.mime)) {
        for (const [k, v] of fields) data.push(`--data-urlencode ${shellQuote(`${encodeURIComponent(wellFormed(k))}=${scalar(v)}`)}`);
      } else if (body.example !== undefined) {
        data.push(`--data-raw ${shellQuote(typeof body.example === 'string' && !/json/i.test(body.mime) ? body.example : pretty(body.example))}`);
      }
    }
  }

  const url = baseUrl(server) + (path && !path.startsWith('/') ? '/' : '') + path + (query.length ? '?' + query.join('&') : '');
  const first = ['curl'];
  if (op.method === 'HEAD') first.push('--head');
  else if (op.method !== 'GET' || data.length) first.push('-X', op.method);
  // senza --globoff curl leggerebbe parentesi graffe e quadre come elenchi di indirizzi
  if (/[{}[\]]/.test(url)) first.push('--globoff');
  first.push(shellQuote(url));
  const lines = [first.join(' ')];
  if (user) lines.push(`-u ${shellQuote(user)}`);
  for (const h of headers) lines.push(`-H ${shellQuote(h)}`);
  if (cookies.length) lines.push(`-b ${shellQuote(cookies.join('; '))}`);
  lines.push(...data);
  return lines.join(' \\\n  ');
}

/** Nomi degli schemi riusabili, con il riferimento che li raggiunge. */
export function namedSchemas(spec: Spec): { name: string; ref: string }[] {
  const base = spec.swagger ? '#/definitions/' : '#/components/schemas/';
  const map = spec.swagger ? own(spec.doc, 'definitions') : own(own(spec.doc, 'components'), 'schemas');
  return entries(map).map(([name]) => ({ name, ref: base + name.replace(/~/g, '~0').replace(/\//g, '~1').replace(/%/g, '%25') }));
}

export const infoOf = (spec: Spec): { title: string; version: string; description: string } => {
  const info = own(spec.doc, 'info');
  return { title: str(info, 'title'), version: str(info, 'version'), description: str(info, 'description') };
};
