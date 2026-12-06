// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Da un JSON di esempio ai tipi TypeScript. Due passi: l'inferenza costruisce un albero di tipi unendo le forme di tutti gli
 * elementi degli array (campi mancanti → opzionali), poi l'emissione dà un nome a ogni oggetto (PascalCase dalla chiave,
 * suffisso numerico in caso di collisione, riuso per forme identiche con lo stesso nome) e scrive il codice.
 */

/** Limite della dimensione del JSON incollato (caratteri). */
export const MAX_INPUT = 500_000;
/** Profondità massima di annidamento. */
export const MAX_DEPTH = 64;

export interface Options {
  /** Nome del tipo radice (viene portato in PascalCase). */
  rootName: string;
  style: 'interface' | 'type';
  /** Campi assenti in alcuni elementi di un array → `campo?:`. Se spento restano obbligatori. */
  optional: boolean;
  readonly: boolean;
  exported: boolean;
  /** Oggetti di forma diversa in uno stesso array: `merge` li unisce in un solo tipo, `union` li tiene separati (`A | B`). */
  objects: 'merge' | 'union';
  /** `null` come `| null`. Se spento si toglie dall'unione e il campo diventa opzionale (un `null` da solo resta `null`). */
  nullable: boolean;
}

export const DEFAULT_OPTIONS: Options = {
  rootName: 'Root',
  style: 'interface',
  optional: true,
  readonly: false,
  exported: true,
  objects: 'merge',
  nullable: true,
};

type PrimName = 'string' | 'number' | 'boolean' | 'null';

interface Prop {
  type: Node;
  optional: boolean;
}
type Node =
  | { k: 'prim'; name: PrimName }
  /** `el` nullo = array vuoto, elemento sconosciuto. */
  | { k: 'array'; el: Node | null }
  | { k: 'object'; props: Map<string, Prop> }
  | { k: 'union'; members: Node[] };
type ObjNode = Extract<Node, { k: 'object' }>;

export type Result =
  | { ok: true; code: string; declarations: number }
  | { ok: false; error: 'empty' | 'tooBig' | 'syntax' | 'tooDeep'; detail?: string };

// ---------------- nomi ----------------

/** Nomi globali che un'interfaccia nuova rovinerebbe (si fonderebbe con la dichiarazione esistente). */
const RESERVED = new Set([
  'String', 'Number', 'Boolean', 'Object', 'Array', 'Date', 'Function', 'Symbol', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Error',
  'RegExp', 'JSON', 'Math', 'BigInt', 'Record', 'Partial', 'Required', 'Readonly', 'Pick', 'Omit', 'Exclude', 'Extract', 'NonNullable',
  'ReturnType', 'Awaited', 'Uppercase', 'Lowercase', 'Capitalize', 'Uncapitalize', 'Iterable', 'Iterator', 'Intl', 'Proxy', 'Reflect',
]);

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** Chiave di proprietà valida senza virgolette (altrimenti si quota). */
export function isValidIdentifier(key: string): boolean {
  return IDENT.test(key);
}

export function propKey(key: string): string {
  return isValidIdentifier(key) ? key : JSON.stringify(key);
}

/** `user_name`, `user-name`, `userName`, `user name` → `UserName`. Chiavi senza lettere o cifre → `Item`; inizio numerico → `T123`. */
export function toPascalCase(key: string): string {
  const parts = key.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  let name = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (name === '') return 'Item';
  if (/^\p{N}/u.test(name)) name = 'T' + name;
  return RESERVED.has(name) ? name + 'Type' : name;
}

/** Nome dell'elemento di un array dal nome dell'array: `Items` → `Item`, `Categories` → `Category`, `Data` → `DataItem`. */
export function singularize(name: string): string {
  const lower = name.toLowerCase();
  let out = name + 'Item';
  if (['news', 'series', 'species'].includes(lower)) return out;
  if (/ies$/i.test(name) && name.length > 4) out = name.slice(0, -3) + 'y';
  else if (/(ss|us|is)$/i.test(name)) out = name + 'Item';
  else if (/(ses|xes|zes|ches|shes)$/i.test(name)) out = name.slice(0, -2);
  else if (/s$/i.test(name) && name.length > 2) out = name.slice(0, -1);
  return RESERVED.has(out) ? out + 'Type' : out;
}

// ---------------- inferenza ----------------

const RANK = { string: 0, number: 1, boolean: 2, array: 3, object: 4, null: 5 } as const;
const rank = (n: Node): number => (n.k === 'prim' ? RANK[n.name] : n.k === 'array' ? RANK.array : RANK.object);

const sameKeys = (a: ObjNode, b: ObjNode): boolean => a.props.size === b.props.size && [...a.props.keys()].every((k) => b.props.has(k));

function mergeObjects(a: ObjNode, b: ObjNode, objects: Options['objects']): ObjNode {
  const props = new Map<string, Prop>();
  for (const [k, p] of a.props) {
    const q = b.props.get(k);
    props.set(k, q ? { type: normalize([p.type, q.type], objects), optional: p.optional || q.optional } : { type: p.type, optional: true });
  }
  for (const [k, q] of b.props) if (!a.props.has(k)) props.set(k, { type: q.type, optional: true });
  return { k: 'object', props };
}

/** Unisce tipi in uno solo: primitivi uguali si fondono, gli array si fondono, gli oggetti secondo la modalità scelta. */
function normalize(list: readonly Node[], objects: Options['objects']): Node {
  const prims = new Map<PrimName, Node>();
  const st: { arr?: Extract<Node, { k: 'array' }> } = {};
  const objs: ObjNode[] = [];
  const visit = (n: Node): void => {
    if (n.k === 'union') return n.members.forEach(visit);
    if (n.k === 'prim') prims.set(n.name, n);
    else if (n.k === 'array') {
      const a = st.arr;
      st.arr = a ? { k: 'array', el: a.el && n.el ? normalize([a.el, n.el], objects) : (a.el ?? n.el) } : n;
    }
    else if (objects === 'merge' && objs.length > 0) objs[0] = mergeObjects(objs[0], n, objects);
    else {
      const i = objs.findIndex((o) => sameKeys(o, n));
      if (i >= 0) objs[i] = mergeObjects(objs[i], n, objects);
      else objs.push(n);
    }
  };
  list.forEach(visit);
  const members = [...prims.values(), ...(st.arr ? [st.arr] : []), ...objs].sort((x, y) => rank(x) - rank(y));
  return members.length === 1 ? members[0] : { k: 'union', members };
}

function infer(value: unknown, objects: Options['objects'], depth: number): Node {
  if (depth > MAX_DEPTH) throw new RangeError('depth');
  if (value === null) return { k: 'prim', name: 'null' };
  if (Array.isArray(value)) {
    let el: Node | null = null;
    for (const v of value) {
      const t = infer(v, objects, depth + 1);
      el = el ? normalize([el, t], objects) : t;
    }
    return { k: 'array', el };
  }
  if (typeof value === 'object') {
    const props = new Map<string, Prop>();
    for (const [k, v] of Object.entries(value)) props.set(k, { type: infer(v, objects, depth + 1), optional: false });
    return { k: 'object', props };
  }
  if (typeof value === 'string') return { k: 'prim', name: 'string' };
  if (typeof value === 'number') return { k: 'prim', name: 'number' };
  if (typeof value === 'boolean') return { k: 'prim', name: 'boolean' };
  return { k: 'prim', name: 'null' }; // non raggiungibile con JSON.parse
}

/** Firma strutturale per riconoscere forme identiche (chiavi ordinate: l'ordine di apparizione non conta). */
function signature(n: Node): string {
  switch (n.k) {
    case 'prim':
      return n.name;
    case 'array':
      return `[${n.el ? signature(n.el) : '?'}]`;
    case 'union':
      return `(${n.members.map(signature).join('|')})`;
    case 'object':
      return `{${[...n.props].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, p]) => `${JSON.stringify(k)}${p.optional ? '?' : ''}:${signature(p.type)}`).join(',')}}`;
  }
}

// ---------------- emissione ----------------

class Emitter {
  /** Dichiarazioni nell'ordine di scoperta (la radice per prima). */
  readonly decls: string[] = [];
  private readonly used = new Set<string>();
  private readonly bySig = new Map<string, string>();

  constructor(private readonly o: Options) {}

  private alloc(base: string): string {
    let name = base;
    for (let i = 2; this.used.has(name); i++) name = base + i;
    this.used.add(name);
    return name;
  }

  private get exp(): string {
    return this.o.exported ? 'export ' : '';
  }

  /** Radice: un oggetto diventa interfaccia (o type), qualsiasi altro valore un alias. */
  root(n: Node): void {
    const base = toPascalCase(this.o.rootName);
    if (n.k === 'object') {
      this.declare(n, base);
      return;
    }
    const name = this.alloc(base);
    const slot = this.decls.push('') - 1;
    this.decls[slot] = `${this.exp}type ${name} = ${this.type(n, name)};`;
  }

  private type(n: Node, base: string): string {
    return this.render(n, base).text;
  }

  /** Testo del tipo e se serve metterlo tra parentesi dentro un array. */
  private render(n: Node, base: string): { text: string; compound: boolean } {
    switch (n.k) {
      case 'prim':
        return { text: n.name, compound: false };
      case 'object':
        return { text: n.props.size === 0 ? 'Record<string, unknown>' : this.declare(n, base), compound: false };
      case 'array': {
        if (!n.el) return { text: this.o.readonly ? 'readonly unknown[]' : 'unknown[]', compound: this.o.readonly };
        const el = this.render(n.el, singularize(base));
        const inner = el.compound ? `(${el.text})` : el.text;
        return this.o.readonly ? { text: `readonly ${inner}[]`, compound: true } : { text: `${inner}[]`, compound: false };
      }
      case 'union': {
        const parts = n.members.map((m) => this.render(m, base).text);
        return { text: parts.join(' | '), compound: parts.length > 1 };
      }
    }
  }

  /** Dichiara un oggetto e ne restituisce il nome (riusando quello di una forma identica con lo stesso nome base). */
  private declare(n: ObjNode, base: string): string {
    const key = `${base}\u0000${signature(n)}`;
    const known = this.bySig.get(key);
    if (known) return known;
    const name = this.alloc(base);
    this.bySig.set(key, name);
    const slot = this.decls.push('') - 1; // posto riservato: i figli si scoprono dopo
    const ro = this.o.readonly ? 'readonly ' : '';
    const lines = [...n.props].map(([k, p]) => {
      let t = p.type;
      let optional = p.optional && this.o.optional;
      if (!this.o.nullable && t.k === 'union' && t.members.some((m) => m.k === 'prim' && m.name === 'null')) {
        const rest = t.members.filter((m) => !(m.k === 'prim' && m.name === 'null'));
        t = rest.length === 1 ? rest[0] : { k: 'union', members: rest };
        optional = true;
      }
      return `  ${ro}${propKey(k)}${optional ? '?' : ''}: ${this.type(t, toPascalCase(k))};`;
    });
    const body = lines.length ? `{\n${lines.join('\n')}\n}` : '{}';
    this.decls[slot] = this.o.style === 'interface' ? `${this.exp}interface ${name} ${body}` : `${this.exp}type ${name} = ${body};`;
    return name;
  }
}

/** Toglie `null` dalle unioni degli elementi degli array quando l'opzione è spenta (altrove lo fa `declare`). */
function dropNullInArrays(n: Node): Node {
  switch (n.k) {
    case 'array': {
      if (!n.el) return n;
      let el = dropNullInArrays(n.el);
      if (el.k === 'union') {
        const rest = el.members.filter((m) => !(m.k === 'prim' && m.name === 'null'));
        el = rest.length === 1 ? rest[0] : { k: 'union', members: rest };
      }
      return { k: 'array', el };
    }
    case 'object':
      return { k: 'object', props: new Map([...n.props].map(([k, p]) => [k, { ...p, type: dropNullInArrays(p.type) }])) };
    case 'union':
      return { k: 'union', members: n.members.map(dropNullInArrays) };
    default:
      return n;
  }
}

export function jsonToTypescript(text: string, options: Partial<Options> = {}): Result {
  const o: Options = { ...DEFAULT_OPTIONS, ...options };
  const src = text.replace(/^﻿/, '').trim();
  if (src === '') return { ok: false, error: 'empty' };
  if (src.length > MAX_INPUT) return { ok: false, error: 'tooBig' };
  let value: unknown;
  try {
    value = JSON.parse(src);
  } catch (e) {
    return { ok: false, error: 'syntax', detail: e instanceof Error ? e.message : undefined };
  }
  let tree: Node;
  try {
    tree = infer(value, o.objects, 0);
  } catch {
    return { ok: false, error: 'tooDeep' };
  }
  if (!o.nullable) tree = dropNullInArrays(tree);
  const em = new Emitter(o);
  em.root(tree);
  return { ok: true, code: em.decls.join('\n\n'), declarations: em.decls.length };
}
