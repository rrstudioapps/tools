// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isValidFormat, KNOWN_FORMATS } from './formats';

export type Draft = '07' | '2020';
export interface Options {
  draft: 'auto' | Draft;
  /** Controlla `format` (in 2020-12 sarebbe solo un'annotazione). */
  formats: boolean;
  /** Con `false` i `pattern` non vengono eseguiti (ripiego quando una regex non finisce). */
  patterns: boolean;
}
export const DEFAULT_OPTIONS: Options = { draft: 'auto', formats: true, patterns: true };

export interface Issue {
  code: string;
  params: Record<string, string | number>;
  /** JSON Pointer del valore nel documento. */
  instancePath: string;
  /** JSON Pointer della parola chiave percorsa nello schema (i `$ref` compaiono nel percorso). */
  schemaPath: string;
}
export interface Warning {
  code: string;
  path: string;
  detail: string;
}
export interface ValidationResult {
  valid: boolean;
  /** Parte dello schema non controllata: l'assenza di errori non basta. */
  incomplete: boolean;
  draft: Draft;
  errors: Issue[];
  errorCount: number;
  warnings: Warning[];
}

export const MAX_ERRORS = 200;
const MAX_WARNINGS = 50;
const MAX_DEPTH = 500;
/** Avvisi che non lasciano parti dello schema senza controllo. */
const HARMLESS = new Set(['siblingsIgnored', 'draftAssumed']);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isSchema = (v: unknown): v is Obj | boolean => isObj(v) || typeof v === 'boolean';
const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const get = (o: Obj, k: string): unknown => (has(o, k) ? o[k] : undefined);
const esc = (s: string): string => s.replace(/~/g, '~0').replace(/\//g, '~1');
const unesc = (s: string): string => s.replace(/~1/g, '/').replace(/~0/g, '~');

const ROOT_BASE = 'https://schema.invalid/root';

const TYPES = ['null', 'boolean', 'object', 'array', 'number', 'integer', 'string'];
type Kind = 'schema' | 'schemaMap' | 'schemaList' | 'nonNegative' | 'number' | 'positive' | 'string' | 'strings' | 'bool' | 'array' | 'any' | 'object';
/** Parole conosciute e forma attesa del loro valore. */
const KEYWORDS: Record<string, Kind> = {
  $schema: 'string', $id: 'string', $anchor: 'string', $dynamicAnchor: 'string', $ref: 'string', $comment: 'string', $vocabulary: 'object',
  $defs: 'schemaMap', definitions: 'schemaMap', type: 'any', enum: 'array', const: 'any',
  minimum: 'number', maximum: 'number', exclusiveMinimum: 'number', exclusiveMaximum: 'number', multipleOf: 'positive',
  minLength: 'nonNegative', maxLength: 'nonNegative', pattern: 'string', format: 'string',
  items: 'any', prefixItems: 'schemaList', additionalItems: 'schema', contains: 'schema', minContains: 'nonNegative', maxContains: 'nonNegative',
  minItems: 'nonNegative', maxItems: 'nonNegative', uniqueItems: 'bool', unevaluatedItems: 'schema',
  properties: 'schemaMap', patternProperties: 'schemaMap', additionalProperties: 'schema', unevaluatedProperties: 'schema', propertyNames: 'schema',
  required: 'strings', minProperties: 'nonNegative', maxProperties: 'nonNegative',
  dependencies: 'object', dependentRequired: 'object', dependentSchemas: 'schemaMap',
  allOf: 'schemaList', anyOf: 'schemaList', oneOf: 'schemaList', not: 'schema', if: 'schema', then: 'schema', else: 'schema',
  title: 'string', description: 'string', default: 'any', examples: 'array', deprecated: 'bool', readOnly: 'bool', writeOnly: 'bool',
  contentEncoding: 'string', contentMediaType: 'string', contentSchema: 'schema',
};
const UNSUPPORTED = ['$dynamicRef', '$recursiveRef', '$recursiveAnchor'];

function shapeOk(kind: Kind, v: unknown): boolean {
  switch (kind) {
    case 'schema': return isSchema(v);
    case 'schemaMap': return isObj(v) && Object.values(v).every(isSchema);
    case 'schemaList': return Array.isArray(v) && v.length > 0 && v.every(isSchema);
    case 'nonNegative': return Number.isInteger(v) && (v as number) >= 0;
    case 'number': return typeof v === 'number';
    case 'positive': return typeof v === 'number' && v > 0;
    case 'string': return typeof v === 'string';
    case 'strings': return Array.isArray(v) && v.every((x) => typeof x === 'string');
    case 'bool': return typeof v === 'boolean';
    case 'array': return Array.isArray(v);
    case 'object': return isObj(v);
    default: return true;
  }
}

function compile(source: string): RegExp | null {
  // prima con la sintassi Unicode (\p{…}); le vecchie regex con escape superflui valgono senza
  for (const flags of ['u', '']) {
    try {
      return new RegExp(source, flags);
    } catch {
      /* si prova la forma successiva */
    }
  }
  return null;
}

interface Target {
  schema: unknown;
  base: string;
}

/** Visita lo schema una volta: registra `$id` e ancore, segnala ciò che non verrà controllato. */
class Registry {
  readonly warnings: Warning[] = [];
  private readonly seen = new Set<string>();
  private readonly resources = new Map<string, Target>();
  readonly bases = new Map<Obj, string>();
  private readonly regexes = new Map<string, RegExp | null>();
  private readonly refs: { ref: string; base: string; path: string }[] = [];

  constructor(root: unknown, readonly draft: Draft, private readonly formats: boolean) {
    this.resources.set(ROOT_BASE, { schema: root, base: ROOT_BASE });
    this.walk(root, ROOT_BASE, '', 0);
    // i riferimenti si controllano alla fine, quando tutti gli $id sono noti (l'elenco può crescere)
    for (let i = 0; i < this.refs.length; i++) {
      const { ref, base, path } = this.refs[i];
      const t = this.resolve(ref, base);
      if (t === 'remote') this.warn('remoteRef', path, ref);
      else if (!t || !isSchema(t.schema)) this.warn('badRef', path, ref);
      else if (isObj(t.schema) && !this.bases.has(t.schema)) this.walk(t.schema, t.base, path + '/$ref', 0);
    }
  }

  warn(code: string, path: string, detail: string): void {
    const key = code + ' ' + path + ' ' + detail;
    if (this.seen.has(key) || this.warnings.length >= MAX_WARNINGS) return;
    this.seen.add(key);
    this.warnings.push({ code, path, detail });
  }

  regex(source: string): RegExp | null {
    let r = this.regexes.get(source);
    if (r === undefined) this.regexes.set(source, (r = compile(source)));
    return r;
  }

  private walk(s: unknown, base: string, path: string, depth: number): void {
    if (!isObj(s) || this.bases.has(s) || depth > MAX_DEPTH) return;
    const d7 = this.draft === '07';
    const refOnly = d7 && typeof get(s, '$ref') === 'string';
    const id = get(s, '$id');
    if (typeof id === 'string' && !refOnly) {
      try {
        const u = new URL(id, base);
        const anchor = u.hash.slice(1);
        u.hash = '';
        base = u.href;
        if (anchor) this.resources.set(base + '#' + anchor, { schema: s, base });
        else this.resources.set(base, { schema: s, base });
      } catch {
        this.warn('badKeyword', path + '/$id', id);
      }
    }
    this.bases.set(s, base);
    for (const k of ['$anchor', '$dynamicAnchor']) {
      const a = get(s, k);
      if (typeof a === 'string') this.resources.set(base + '#' + a, { schema: s, base });
    }
    if (refOnly && Object.keys(s).some((k) => k !== '$ref' && has(KEYWORDS, k) && !['$schema', '$id', '$comment', 'title', 'description', 'definitions', '$defs', 'default', 'examples'].includes(k)))
      this.warn('siblingsIgnored', path + '/$ref', '$ref');

    for (const [k, v] of Object.entries(s)) {
      const at = path + '/' + esc(k);
      if (UNSUPPORTED.includes(k)) {
        this.warn('unsupported', at, k);
        continue;
      }
      if (!has(KEYWORDS, k)) {
        this.warn('unknownKeyword', at, k);
        continue;
      }
      // parole di un'altra bozza: ci sono ma non contano
      const foreign = d7
        ? ['prefixItems', 'dependentRequired', 'dependentSchemas', 'unevaluatedItems', 'unevaluatedProperties', 'minContains', 'maxContains', '$anchor'].includes(k)
        : k === 'additionalItems' || k === 'dependencies';
      if (foreign) this.warn('otherDraft', at, k);
      let kind = KEYWORDS[k];
      if (k === 'items') kind = d7 && Array.isArray(v) ? 'schemaList' : 'schema';
      if (!shapeOk(kind, v)) {
        // draft 7 ammette `items: []` e `enum` vuoto
        if (!(d7 && k === 'items' && Array.isArray(v) && v.length === 0)) this.warn('badKeyword', at, k);
        continue;
      }
      if (k === 'type' && !(Array.isArray(v) ? v : [v]).every((t) => TYPES.includes(t as string))) this.warn('badKeyword', at, k);
      if (k === '$ref') this.refs.push({ ref: v as string, base, path: at });
      if (k === 'pattern' && !this.regex(v as string)) this.warn('badPattern', at, v as string);
      if (k === 'format' && this.formats && !KNOWN_FORMATS.has(v as string)) this.warn('unknownFormat', at, v as string);
      if (kind === 'schema') this.walk(v, base, at, depth + 1);
      else if (kind === 'schemaList') (v as unknown[]).forEach((x, i) => this.walk(x, base, at + '/' + i, depth + 1));
      else if (kind === 'schemaMap') {
        for (const [name, x] of Object.entries(v as Obj)) {
          if (k === 'patternProperties' && !this.regex(name)) this.warn('badPattern', at + '/' + esc(name), name);
          this.walk(x, base, at + '/' + esc(name), depth + 1);
        }
      } else if (k === 'dependencies') {
        for (const [name, x] of Object.entries(v as Obj)) if (!Array.isArray(x)) this.walk(x, base, at + '/' + esc(name), depth + 1);
      }
    }
  }

  /** `remote` = il documento non è fra quelli dello schema; null = puntatore o ancora inesistente. */
  resolve(ref: string, base: string): Target | 'remote' | null {
    let url: string;
    let fragment: string;
    try {
      const u = new URL(ref, base);
      fragment = decodeURIComponent(u.hash.slice(1));
      u.hash = '';
      url = u.href;
    } catch {
      return null;
    }
    const res = this.resources.get(url);
    if (fragment && !fragment.startsWith('/')) return this.resources.get(url + '#' + fragment) ?? (res ? null : 'remote');
    if (!res) return 'remote';
    let node = res.schema;
    let nodeBase = res.base;
    for (const token of fragment ? fragment.slice(1).split('/').map(unesc) : []) {
      if (typeof node !== 'object' || node === null || !has(node, token)) return null;
      node = (node as Obj)[token];
      if (isObj(node)) nodeBase = this.bases.get(node) ?? nodeBase;
    }
    return { schema: node, base: nodeBase };
  }
}

/** Forma canonica per confrontare valori JSON (chiavi ordinate). */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (isObj(v)) return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v) ?? 'null';
}

/** Numero come intero × 10^esponente, per `multipleOf` senza errori della virgola mobile. */
function decimalParts(n: number): [bigint, number] {
  const [mantissa, exp = '0'] = String(n).split('e');
  const [int, frac = ''] = mantissa.split('.');
  return [BigInt(int + frac), Number(exp) - frac.length];
}

export function isMultipleOf(value: number, step: number): boolean {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return false;
  const [a, ea] = decimalParts(value);
  const [b, eb] = decimalParts(step);
  const low = Math.min(ea, eb);
  return (a * 10n ** BigInt(ea - low)) % (b * 10n ** BigInt(eb - low)) === 0n;
}

function typeOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

const show = (v: unknown): string => {
  const s = JSON.stringify(v) ?? '';
  return s.length > 80 ? s.slice(0, 80) + '…' : s;
};

interface Outcome {
  errors: Issue[];
  count: number;
  /** Proprietà e indici già valutati, per `unevaluated*`. */
  props: Set<string>;
  items: Set<number>;
}

class Evaluator {
  private readonly active = new Map<Obj, Set<string>>();

  constructor(private readonly reg: Registry, private readonly opts: Options) {}

  run(schema: unknown, value: unknown, at: string, path: string, depth: number): Outcome {
    const out: Outcome = { errors: [], count: 0, props: new Set(), items: new Set() };
    const fail = (code: string, keyword: string, params: Issue['params'] = {}, where = at): void => {
      out.count++;
      if (out.errors.length < MAX_ERRORS) out.errors.push({ code, params, instancePath: where, schemaPath: keyword ? path + '/' + keyword : path });
    };
    if (schema === false) fail('false', '');
    if (!isObj(schema)) return out;
    if (depth > MAX_DEPTH) {
      this.reg.warn('tooDeep', path, String(MAX_DEPTH));
      return out;
    }
    // stesso schema sullo stesso valore, ancora aperto: il riferimento gira in tondo
    let open = this.active.get(schema);
    if (!open) this.active.set(schema, (open = new Set()));
    if (open.has(at)) {
      this.reg.warn('loop', path, at);
      return out;
    }
    open.add(at);
    this.keywords(schema, value, at, path, depth, out, fail);
    open.delete(at);
    return out;
  }

  private keywords(s: Obj, value: unknown, at: string, path: string, depth: number, out: Outcome, fail: (code: string, keyword: string, params?: Issue['params'], where?: string) => void): void {
    const d7 = this.reg.draft === '07';
    const merge = (r: Outcome): void => {
      out.count += r.count;
      for (const e of r.errors) if (out.errors.length < MAX_ERRORS) out.errors.push(e);
    };
    const annotate = (r: Outcome): void => {
      for (const p of r.props) out.props.add(p);
      for (const i of r.items) out.items.add(i);
    };
    /** Schema applicato allo stesso valore. */
    const inPlace = (sub: unknown, keyword: string): Outcome => this.run(sub, value, at, path + '/' + keyword, depth + 1);
    const apply = (sub: unknown, keyword: string): void => {
      const r = inPlace(sub, keyword);
      merge(r);
      annotate(r);
    };

    const ref = get(s, '$ref');
    if (typeof ref === 'string') {
      const t = this.reg.resolve(ref, this.reg.bases.get(s) ?? ROOT_BASE);
      if (t && t !== 'remote') apply(t.schema, '$ref');
      // in draft 7 le parole accanto a $ref non contano
      if (d7) return;
    }

    const type = get(s, 'type');
    if (type !== undefined) {
      const wanted = (Array.isArray(type) ? type : [type]).filter((t): t is string => TYPES.includes(t as string));
      const actual = typeOf(value);
      if (wanted.length && !wanted.some((t) => t === actual || (t === 'integer' && Number.isInteger(value)))) fail('type', 'type', { expected: wanted.join(' | '), actual });
    }
    const en = get(s, 'enum');
    if (Array.isArray(en)) {
      const c = canonical(value);
      if (!en.some((x) => canonical(x) === c)) fail('enum', 'enum', { values: show(en) });
    }
    if (has(s, 'const') && canonical(s['const']) !== canonical(value)) fail('const', 'const', { value: show(s['const']) });

    /** Confronta una misura con la parola `keyword`, se c'è. */
    const limit = (keyword: string, ok: (n: number) => boolean): void => {
      const n = get(s, keyword);
      if (typeof n === 'number' && !ok(n)) fail(keyword, keyword, { limit: n });
    };

    if (typeof value === 'number') {
      limit('minimum', (n) => value >= n);
      limit('maximum', (n) => value <= n);
      limit('exclusiveMinimum', (n) => value > n);
      limit('exclusiveMaximum', (n) => value < n);
      limit('multipleOf', (n) => n <= 0 || isMultipleOf(value, n));
    }

    if (typeof value === 'string') {
      const length = [...value].length;
      limit('minLength', (n) => length >= n);
      limit('maxLength', (n) => length <= n);
      const pattern = get(s, 'pattern');
      if (typeof pattern === 'string') {
        if (!this.opts.patterns) this.reg.warn('patternSkipped', path + '/pattern', pattern);
        else if (this.reg.regex(pattern)?.test(value) === false) fail('pattern', 'pattern', { pattern });
      }
      const format = get(s, 'format');
      if (this.opts.formats && typeof format === 'string' && !isValidFormat(format, value)) fail('format', 'format', { format });
    }

    if (Array.isArray(value)) this.array(s, value, at, path, depth, out, fail, merge, limit);
    if (isObj(value)) this.object(s, value, at, path, depth, out, fail, merge, limit);

    const allOf = get(s, 'allOf');
    if (Array.isArray(allOf)) allOf.forEach((sub, i) => apply(sub, 'allOf/' + i));

    for (const keyword of ['anyOf', 'oneOf'] as const) {
      const list = get(s, keyword);
      if (!Array.isArray(list) || !list.length) continue;
      const results = list.map((sub, i) => inPlace(sub, keyword + '/' + i));
      const good = results.filter((r) => r.count === 0);
      good.forEach(annotate);
      if (keyword === 'oneOf' && good.length > 1) {
        fail('oneOfMany', keyword, { matches: results.map((r, i) => (r.count === 0 ? i : -1)).filter((i) => i >= 0).join(', ') });
      } else if (!good.length) {
        fail(keyword, keyword, { total: list.length });
        // qualche motivo per ogni alternativa, per capire quale era vicina
        results.forEach((r) => merge({ ...r, errors: r.errors.slice(0, 3), count: Math.min(r.count, 3) }));
      }
    }

    if (has(s, 'not') && inPlace(s['not'], 'not').count === 0) fail('not', 'not');

    if (has(s, 'if')) {
      const test = inPlace(s['if'], 'if');
      const branch = test.count === 0 ? 'then' : 'else';
      if (test.count === 0) annotate(test);
      if (has(s, branch)) apply(s[branch], branch);
    }

    // dependencies (draft 7), dependentRequired e dependentSchemas
    if (isObj(value)) {
      const keyword = d7 ? ['dependencies'] : ['dependentRequired', 'dependentSchemas'];
      for (const k of keyword) {
        const deps = get(s, k);
        if (!isObj(deps)) continue;
        for (const [name, dep] of Object.entries(deps)) {
          if (!has(value, name)) continue;
          if (Array.isArray(dep)) {
            for (const need of dep) if (typeof need === 'string' && !has(value, need)) fail('dependentRequired', k + '/' + esc(name), { property: need, because: name });
          } else apply(dep, k + '/' + esc(name));
        }
      }
    }

    // dopo tutti gli altri: resta ciò che nessuno ha valutato
    if (!d7 && isObj(value) && has(s, 'unevaluatedProperties')) {
      for (const [name, v] of Object.entries(value)) {
        if (out.props.has(name)) continue;
        out.props.add(name);
        const where = at + '/' + esc(name);
        if (s['unevaluatedProperties'] === false) fail('unevaluatedProperties', 'unevaluatedProperties', { property: name }, where);
        else merge(this.run(s['unevaluatedProperties'], v, where, path + '/unevaluatedProperties', depth + 1));
      }
    }
    if (!d7 && Array.isArray(value) && has(s, 'unevaluatedItems')) {
      value.forEach((v, i) => {
        if (out.items.has(i)) return;
        out.items.add(i);
        merge(this.run(s['unevaluatedItems'], v, at + '/' + i, path + '/unevaluatedItems', depth + 1));
      });
    }
  }

  private array(
    s: Obj, value: unknown[], at: string, path: string, depth: number, out: Outcome,
    fail: (code: string, keyword: string, params?: Issue['params'], where?: string) => void,
    merge: (r: Outcome) => void, limit: (keyword: string, ok: (n: number) => boolean) => void,
  ): void {
    const d7 = this.reg.draft === '07';
    limit('minItems', (n) => value.length >= n);
    limit('maxItems', (n) => value.length <= n);
    if (get(s, 'uniqueItems') === true) {
      const first = new Map<string, number>();
      for (let i = 0; i < value.length; i++) {
        const c = canonical(value[i]);
        const before = first.get(c);
        if (before !== undefined) {
          fail('uniqueItems', 'uniqueItems', { first: before, second: i });
          break;
        }
        first.set(c, i);
      }
    }
    const one = (sub: unknown, i: number, keyword: string): void => {
      out.items.add(i);
      merge(this.run(sub, value[i], at + '/' + i, path + '/' + keyword, depth + 1));
    };
    const items = get(s, 'items');
    const tupleKey = d7 ? 'items' : 'prefixItems';
    const tuple = get(s, tupleKey);
    let from = 0;
    if (Array.isArray(tuple)) {
      from = tuple.length;
      tuple.slice(0, value.length).forEach((sub, i) => one(sub, i, tupleKey + '/' + i));
    }
    const restKey = d7 && Array.isArray(items) ? 'additionalItems' : 'items';
    const rest = get(s, restKey);
    if (isSchema(rest)) for (let i = from; i < value.length; i++) one(rest, i, restKey);

    if (has(s, 'contains')) {
      let found = 0;
      value.forEach((v, i) => {
        if (this.run(s['contains'], v, at + '/' + i, path + '/contains', depth + 1).count === 0) {
          found++;
          out.items.add(i);
        }
      });
      const min = !d7 && typeof s['minContains'] === 'number' ? s['minContains'] : null;
      if (min !== null && found < min) fail('minContains', 'minContains', { limit: min, found });
      else if (min === null && found === 0) fail('contains', 'contains');
      const max = get(s, 'maxContains');
      if (!d7 && typeof max === 'number' && found > max) fail('maxContains', 'maxContains', { limit: max, found });
    }
  }

  private object(
    s: Obj, value: Obj, at: string, path: string, depth: number, out: Outcome,
    fail: (code: string, keyword: string, params?: Issue['params'], where?: string) => void,
    merge: (r: Outcome) => void, limit: (keyword: string, ok: (n: number) => boolean) => void,
  ): void {
    const names = Object.keys(value);
    limit('minProperties', (n) => names.length >= n);
    limit('maxProperties', (n) => names.length <= n);
    const required = get(s, 'required');
    if (Array.isArray(required)) for (const r of required) if (typeof r === 'string' && !has(value, r)) fail('required', 'required', { property: r });

    const props = get(s, 'properties');
    const patterns = get(s, 'patternProperties');
    const extra = get(s, 'additionalProperties');
    const nameSchema = get(s, 'propertyNames');
    for (const name of names) {
      const where = at + '/' + esc(name);
      if (nameSchema !== undefined && this.run(nameSchema, name, where, path + '/propertyNames', depth + 1).count > 0)
        fail('propertyNames', 'propertyNames', { property: name }, where);
      let matched = false;
      const one = (sub: unknown, keyword: string): void => {
        matched = true;
        out.props.add(name);
        merge(this.run(sub, value[name], where, path + '/' + keyword, depth + 1));
      };
      if (isObj(props) && has(props, name)) one(props[name], 'properties/' + esc(name));
      if (isObj(patterns)) {
        for (const [source, sub] of Object.entries(patterns)) {
          if (!this.opts.patterns) {
            this.reg.warn('patternSkipped', path + '/patternProperties', source);
            matched = true; // non si sa se corrisponde: non va trattata come proprietà in più
          } else if (this.reg.regex(source)?.test(name)) one(sub, 'patternProperties/' + esc(source));
        }
      }
      if (!matched && extra !== undefined) {
        out.props.add(name);
        if (extra === false) fail('additionalProperties', 'additionalProperties', { property: name }, where);
        else merge(this.run(extra, value[name], where, path + '/additionalProperties', depth + 1));
      }
    }
  }
}

export function detectDraft(schema: unknown): { draft: Draft; assumed: boolean } {
  const uri = isObj(schema) && typeof schema['$schema'] === 'string' ? schema['$schema'] : '';
  if (/draft-07/.test(uri)) return { draft: '07', assumed: false };
  if (/draft-0[346]/.test(uri)) return { draft: '07', assumed: true };
  return { draft: '2020', assumed: uri !== '' && !/2020-12/.test(uri) };
}

export function validate(schema: unknown, instance: unknown, options: Partial<Options> = {}): ValidationResult {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const detected = detectDraft(schema);
  const draft = opts.draft === 'auto' ? detected.draft : opts.draft;
  const reg = new Registry(schema, draft, opts.formats);
  if (!isSchema(schema)) reg.warn('badSchema', '', typeOf(schema));
  if (opts.draft === 'auto' && detected.assumed && isObj(schema)) reg.warn('draftAssumed', '/$schema', String(schema['$schema']));
  const out = new Evaluator(reg, opts).run(schema, instance, '', '', 0);
  return {
    valid: out.count === 0,
    incomplete: reg.warnings.some((w) => !HARMLESS.has(w.code)),
    draft,
    errors: out.errors,
    errorCount: out.count,
    warnings: reg.warnings,
  };
}
