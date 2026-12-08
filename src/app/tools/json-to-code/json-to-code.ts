// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Da un JSON di esempio a tipi e classi in Go, Python, Java, Kotlin, C# e Rust. Due passi: l'inferenza costruisce un albero
 * di tipi unendo le forme di tutti gli elementi degli array (campi mancanti → opzionali, `null` → nullable, interi e decimali
 * distinti), poi l'emissione dà un nome a ogni oggetto e scrive il codice con le regole del linguaggio scelto.
 */

export const MAX_INPUT = 500_000;
export const MAX_DEPTH = 64;

export type Lang = 'go' | 'python-dataclass' | 'python-typeddict' | 'java-record' | 'java-class' | 'kotlin' | 'csharp' | 'rust';
export const LANGS: readonly Lang[] = ['go', 'python-dataclass', 'python-typeddict', 'java-record', 'java-class', 'kotlin', 'csharp', 'rust'];

export interface Options {
  lang: Lang;
  /** Nome del tipo radice (viene portato in PascalCase). */
  rootName: string;
  /** Campi assenti in alcuni elementi di un array → opzionali. Se spento restano obbligatori. */
  optional: boolean;
}

export const DEFAULT_OPTIONS: Options = { lang: 'go', rootName: 'Root', optional: true };

export type Result =
  | { ok: true; code: string; declarations: number }
  | { ok: false; error: 'empty' | 'tooBig' | 'syntax' | 'tooDeep' | 'scalarRoot'; detail?: string };

// ---------------- nomi ----------------

/** Parole di una chiave: `userName`, `user_name`, `user-name`, `HTTPCode` → user/name, user/name, user/name, HTTP/Code. */
export function splitWords(key: string): string[] {
  return key
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/** Parole utilizzabili in un identificatore: mai vuote, mai con una cifra all'inizio. */
function safeWords(key: string): string[] {
  const w = splitWords(key);
  return w.length === 0 || /^\p{N}/u.test(w[0]) ? ['field', ...w] : w;
}

export const toPascal = (key: string): string => safeWords(key).map(cap).join('');
export const toCamel = (key: string): string => {
  const w = safeWords(key);
  return w[0].toLowerCase() + w.slice(1).map(cap).join('');
};
export const toSnake = (key: string): string => safeWords(key).map((w) => w.toLowerCase()).join('_');

/** Nome del tipo radice o di un oggetto: PascalCase, `Item` se la chiave non ha lettere né cifre. */
function typeBase(key: string): string {
  const w = splitWords(key);
  if (w.length === 0) return 'Item';
  const name = w.map(cap).join('');
  return /^\p{N}/u.test(name) ? 'T' + name : name;
}

/** Nome dell'elemento di un array dal nome dell'array: `Items` → `Item`, `Categories` → `Category`, `Data` → `DataItem`. */
export function singularize(name: string): string {
  const lower = name.toLowerCase();
  if (['news', 'series', 'species'].includes(lower)) return name + 'Item';
  if (/ies$/i.test(name) && name.length > 4) return name.slice(0, -3) + 'y';
  if (/(ss|us|is)$/i.test(name)) return name + 'Item';
  if (/(ses|xes|zes|ches|shes)$/i.test(name)) return name.slice(0, -2);
  if (/s$/i.test(name) && name.length > 2) return name.slice(0, -1);
  return name + 'Item';
}

const words = (s: string): Set<string> => new Set(s.split(' '));

const PY_KEYWORDS = words('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case type print');
const JAVA_KEYWORDS = words('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null var record');
const KOTLIN_KEYWORDS = words('as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while by catch constructor delegate dynamic field file finally get import init param property receiver set setparam value where');
const RUST_KEYWORDS = words('as break const continue crate else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while async await dyn abstract become box do final macro override priv typeof unsized virtual yield try');
const CSHARP_KEYWORDS = words('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while');

// ---------------- inferenza ----------------

type Prim = 'string' | 'int' | 'long' | 'float' | 'bool';
type Ty = { k: 'prim'; p: Prim } | { k: 'array'; el: Slot | null } | { k: 'object'; props: Map<string, Prop> } | { k: 'any' };
/** Un valore con il suo `null`: `ty` nullo = si è visto solo `null`. */
interface Slot {
  ty: Ty | null;
  nullable: boolean;
}
interface Prop {
  slot: Slot;
  optional: boolean;
}
type ObjTy = Extract<Ty, { k: 'object' }>;

const ANY: Ty = { k: 'any' };

function mergePrim(a: Prim, b: Prim): Ty {
  if (a === b) return { k: 'prim', p: a };
  const num = (p: Prim): boolean => p === 'int' || p === 'long' || p === 'float';
  if (!num(a) || !num(b)) return ANY;
  return { k: 'prim', p: a === 'float' || b === 'float' ? 'float' : 'long' };
}

function mergeTy(a: Ty, b: Ty): Ty {
  if (a.k === 'prim' && b.k === 'prim') return mergePrim(a.p, b.p);
  if (a.k === 'array' && b.k === 'array') return { k: 'array', el: a.el && b.el ? mergeSlot(a.el, b.el) : (a.el ?? b.el) };
  if (a.k === 'object' && b.k === 'object') return mergeObjects(a, b);
  return ANY;
}

function mergeSlot(a: Slot, b: Slot): Slot {
  return { ty: a.ty && b.ty ? mergeTy(a.ty, b.ty) : (a.ty ?? b.ty), nullable: a.nullable || b.nullable };
}

function mergeObjects(a: ObjTy, b: ObjTy): ObjTy {
  const props = new Map<string, Prop>();
  for (const [k, p] of a.props) {
    const q = b.props.get(k);
    props.set(k, q ? { slot: mergeSlot(p.slot, q.slot), optional: p.optional || q.optional } : { slot: p.slot, optional: true });
  }
  for (const [k, q] of b.props) if (!a.props.has(k)) props.set(k, { slot: q.slot, optional: true });
  return { k: 'object', props };
}

function infer(value: unknown, depth: number): Slot {
  if (depth > MAX_DEPTH) throw new RangeError('depth');
  if (value === null) return { ty: null, nullable: true };
  if (Array.isArray(value)) {
    let el: Slot | null = null;
    for (const v of value) {
      const s = infer(v, depth + 1);
      el = el ? mergeSlot(el, s) : s;
    }
    return { ty: { k: 'array', el }, nullable: false };
  }
  if (typeof value === 'object') {
    const props = new Map<string, Prop>();
    for (const [k, v] of Object.entries(value)) props.set(k, { slot: infer(v, depth + 1), optional: false });
    return { ty: { k: 'object', props }, nullable: false };
  }
  if (typeof value === 'string') return { ty: { k: 'prim', p: 'string' }, nullable: false };
  if (typeof value === 'boolean') return { ty: { k: 'prim', p: 'bool' }, nullable: false };
  if (typeof value === 'number') {
    const p: Prim = !Number.isSafeInteger(value) ? 'float' : Math.abs(value) > 2_147_483_647 ? 'long' : 'int';
    return { ty: { k: 'prim', p }, nullable: false };
  }
  return { ty: null, nullable: true }; // non raggiungibile con JSON.parse
}

/** Firma strutturale per riconoscere forme identiche (chiavi ordinate). */
function signature(s: Slot): string {
  const q = s.nullable ? '?' : '';
  const t = s.ty;
  if (!t) return 'null';
  switch (t.k) {
    case 'prim':
      return t.p + q;
    case 'any':
      return 'any';
    case 'array':
      return `[${t.el ? signature(t.el) : '?'}]${q}`;
    case 'object':
      return `{${[...t.props].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, p]) => `${JSON.stringify(k)}${p.optional ? '?' : ''}:${signature(p.slot)}`).join(',')}}${q}`;
  }
}

// ---------------- strategie per linguaggio ----------------

interface Field {
  /** Chiave originale nel JSON. */
  key: string;
  /** Nome nel linguaggio (uguale alla chiave se non serve rinominare). */
  name: string;
  type: string;
  /** Il campo può mancare nel JSON. */
  optional: boolean;
  /** Il tipo ammette «nessun valore» (null o assente). */
  nullable: boolean;
}
interface Decl {
  name: string;
  fields: Field[];
  deps: Set<string>;
}
interface Strategy {
  reserved: Set<string>;
  prim(p: Prim, boxed: boolean): string;
  any: string;
  emptyObject: string;
  list(el: string): string;
  nullable(t: string, ty: Ty | null): string;
  /** Nome del campo dalle parole della chiave; `null` = tenere la chiave così com'è (TypedDict). */
  fieldName(key: string): string | null;
  /** Un campo assente non rende il tipo nullable (TypedDict usa NotRequired). */
  optionalIsNullable: boolean;
  decl(d: Decl): string;
  alias(name: string, type: string): string;
  header(code: string): string;
}

const q = (s: string): string => JSON.stringify(s);
const pad = (s: string, n: number): string => s + ' '.repeat(Math.max(0, n - s.length));
const when = (cond: boolean, line: string): string[] => (cond ? [line] : []);

/** Etichetta del tag Go: tra apici inversi, oppure tra virgolette se la chiave contiene un apice inverso. */
function goTag(key: string, omit: boolean): string {
  const inner = `json:${q(key + (omit ? ',omitempty' : ''))}`;
  return inner.includes('`') ? JSON.stringify(inner) : '`' + inner + '`';
}

const goStrategy: Strategy = {
  reserved: new Set(),
  prim: (p) => ({ string: 'string', int: 'int', long: 'int64', float: 'float64', bool: 'bool' })[p],
  any: 'any',
  emptyObject: 'map[string]any',
  list: (el) => `[]${el}`,
  nullable: (t, ty) => (ty && (ty.k === 'array' || ty.k === 'any') ? t : t.startsWith('map[') ? t : '*' + t),
  fieldName: (key) => toPascal(key),
  optionalIsNullable: true,
  decl(d) {
    const nameW = Math.max(...d.fields.map((f) => f.name.length));
    const typeW = Math.max(...d.fields.map((f) => f.type.length));
    const lines = d.fields.map((f) => `\t${pad(f.name, nameW)} ${pad(f.type, typeW)} ${goTag(f.key, f.optional)}`.trimEnd());
    return `type ${d.name} struct {\n${lines.join('\n')}\n}`;
  },
  alias: (name, type) => `type ${name} ${type}`,
  header: () => '',
};

const PY_RESERVED_TYPES = words('Any Optional List Dict Union TypedDict NotRequired Callable Tuple Set Type Literal dataclass field Exception Warning Ellipsis NotImplemented True False None ValueError KeyError TypeError');

function pyName(key: string): string {
  const n = toSnake(key);
  return PY_KEYWORDS.has(n) ? n + '_' : n;
}

const pyBase: Omit<Strategy, 'decl' | 'fieldName' | 'optionalIsNullable' | 'header'> = {
  reserved: PY_RESERVED_TYPES,
  prim: (p) => ({ string: 'str', int: 'int', long: 'int', float: 'float', bool: 'bool' })[p],
  any: 'Any',
  emptyObject: 'dict[str, Any]',
  list: (el) => `list[${el}]`,
  nullable: (t, ty) => (ty && ty.k === 'any' ? t : `Optional[${t}]`),
  alias: (name, type) => `${name} = ${type}`,
};

function pyHeader(code: string, withDataclass: boolean): string {
  const typing = ['Any', 'NotRequired', 'Optional', 'TypedDict'].filter((n) => new RegExp(`\\b${n}\\b`).test(code));
  return [
    'from __future__ import annotations',
    ...when(withDataclass, 'from dataclasses import dataclass'),
    ...(typing.length ? [`from typing import ${typing.join(', ')}`] : []),
  ].join('\n');
}

const pyDataclass: Strategy = {
  ...pyBase,
  fieldName: pyName,
  optionalIsNullable: true,
  decl(d) {
    // in un dataclass i campi con valore predefinito vanno dopo quelli obbligatori
    const fields = [...d.fields.filter((f) => !f.nullable), ...d.fields.filter((f) => f.nullable)];
    const lines = fields.map((f) => `    ${f.name}: ${f.type}${f.nullable ? ' = None' : ''}${f.name !== f.key ? `  # JSON: ${q(f.key)}` : ''}`);
    return `@dataclass\nclass ${d.name}:\n${lines.join('\n')}`;
  },
  header: (code) => pyHeader(code, true),
};

const PY_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const pyTypedDict: Strategy = {
  ...pyBase,
  fieldName: () => null,
  optionalIsNullable: false,
  decl(d) {
    const t = (f: Field): string => (f.optional ? `NotRequired[${f.type}]` : f.type);
    if (d.fields.every((f) => PY_IDENT.test(f.key) && !PY_KEYWORDS.has(f.key))) {
      return `class ${d.name}(TypedDict):\n${d.fields.map((f) => `    ${f.key}: ${t(f)}`).join('\n')}`;
    }
    // chiavi che non sono identificatori: sintassi funzionale
    return `${d.name} = TypedDict(${q(d.name)}, {\n${d.fields.map((f) => `    ${q(f.key)}: ${t(f)},`).join('\n')}\n})`;
  },
  header: (code) => pyHeader(code, false),
};

const JAVA_RESERVED_TYPES = words('String Integer Long Double Boolean Object List Map Optional Record Class Number Character Math System Void Override Iterable Collection Set Thread Error Exception Enum JsonProperty');

function javaName(key: string): string {
  const n = toCamel(key);
  return JAVA_KEYWORDS.has(n) ? n + 'Value' : n;
}

const javaBase = {
  reserved: JAVA_RESERVED_TYPES,
  prim: (p: Prim, boxed: boolean) =>
    ({ string: 'String', int: boxed ? 'Integer' : 'int', long: boxed ? 'Long' : 'long', float: boxed ? 'Double' : 'double', bool: boxed ? 'Boolean' : 'boolean' })[p],
  any: 'Object',
  emptyObject: 'Map<String, Object>',
  list: (el: string) => `List<${el}>`,
  // i tipi nullable sono già «boxed» o oggetti: niente da aggiungere
  nullable: (t: string) => t,
  fieldName: javaName,
  optionalIsNullable: true,
  alias: (name: string, type: string) => `// The JSON root is ${type} (${name})`,
  header(code: string) {
    return [
      ...when(code.includes('@JsonProperty'), 'import com.fasterxml.jackson.annotation.JsonProperty;'),
      ...when(/\bList</.test(code), 'import java.util.List;'),
      ...when(/\bMap</.test(code), 'import java.util.Map;'),
    ].join('\n');
  },
};

const jsonProp = (f: Field): string => (f.name !== f.key ? `@JsonProperty(${q(f.key)}) ` : '');

const javaRecord: Strategy = {
  ...javaBase,
  decl(d) {
    const lines = d.fields.map((f) => `    ${jsonProp(f)}${f.type} ${f.name}`);
    return `record ${d.name}(\n${lines.join(',\n')}\n) {}`;
  },
};

const javaClass: Strategy = {
  ...javaBase,
  decl(d) {
    const lines = d.fields.flatMap((f) => [...when(f.name !== f.key, `    @JsonProperty(${q(f.key)})`), `    public ${f.type} ${f.name};`]);
    return `class ${d.name} {\n${lines.join('\n')}\n}`;
  },
};

const KOTLIN_RESERVED_TYPES = words('String Int Long Double Boolean Any Unit Nothing List Map Set Array Pair Triple Number Char Float Byte Short Result Serializable SerialName JsonElement');

const kotlin: Strategy = {
  reserved: KOTLIN_RESERVED_TYPES,
  prim: (p) => ({ string: 'String', int: 'Int', long: 'Long', float: 'Double', bool: 'Boolean' })[p],
  any: 'JsonElement',
  emptyObject: 'Map<String, JsonElement>',
  list: (el) => `List<${el}>`,
  nullable: (t, ty) => (ty && ty.k === 'any' ? t : t + '?'),
  fieldName(key) {
    const n = toCamel(key);
    return KOTLIN_KEYWORDS.has(n) ? n + 'Value' : n;
  },
  optionalIsNullable: true,
  decl(d) {
    const lines = d.fields.map((f) => `    ${f.name !== f.key ? `@SerialName(${q(f.key).replace(/\$/g, '\\$')}) ` : ''}val ${f.name}: ${f.type}${f.nullable ? ' = null' : ''},`);
    return `@Serializable\ndata class ${d.name}(\n${lines.join('\n')}\n)`;
  },
  alias: (name, type) => `typealias ${name} = ${type}`,
  header: (code) =>
    [
      'import kotlinx.serialization.Serializable',
      ...when(code.includes('@SerialName'), 'import kotlinx.serialization.SerialName'),
      ...when(/\bJsonElement\b/.test(code), 'import kotlinx.serialization.json.JsonElement'),
    ].join('\n'),
};

const CSHARP_RESERVED_TYPES = words('String Int32 Int64 Double Boolean Object List Dictionary Type Task Action Func Exception Array DateTime Guid Math Console Attribute Enum Nullable JsonPropertyName');

const csharp: Strategy = {
  reserved: CSHARP_RESERVED_TYPES,
  prim: (p) => ({ string: 'string', int: 'int', long: 'long', float: 'double', bool: 'bool' })[p],
  any: 'object',
  emptyObject: 'Dictionary<string, object>',
  list: (el) => `List<${el}>`,
  nullable: (t, ty) => (ty && ty.k === 'any' ? t : t + '?'),
  fieldName: toPascal,
  optionalIsNullable: true,
  decl(d) {
    const lines = d.fields.map((f) => {
      // un membro non può avere lo stesso nome del tipo che lo contiene
      const name = f.name === d.name ? f.name + 'Value' : f.name;
      return `    [JsonPropertyName(${q(f.key)})]\n    public ${f.type} ${name} { get; set; }`;
    });
    return `public class ${d.name}\n{\n${lines.join('\n\n')}\n}`;
  },
  alias: (name, type) => `// The JSON root is ${type} (${name})`,
  header: (code) =>
    [
      ...when(/\b(List|Dictionary)</.test(code), 'using System.Collections.Generic;'),
      'using System.Text.Json.Serialization;',
    ].join('\n'),
};

const RUST_RESERVED_TYPES = words('String Vec Option Box Result Value Map Self Some None Ok Err Deserialize Serialize Debug Clone Default Copy Drop Fn Send Sync Sized Iterator From Into');

const rust: Strategy = {
  reserved: RUST_RESERVED_TYPES,
  prim: (p) => ({ string: 'String', int: 'i32', long: 'i64', float: 'f64', bool: 'bool' })[p],
  any: 'serde_json::Value',
  emptyObject: 'serde_json::Map<String, serde_json::Value>',
  list: (el) => `Vec<${el}>`,
  nullable: (t, ty) => (ty && ty.k === 'any' ? t : `Option<${t}>`),
  fieldName(key) {
    const n = toSnake(key);
    return RUST_KEYWORDS.has(n) ? n + '_' : n;
  },
  optionalIsNullable: true,
  decl(d) {
    const lines = d.fields.flatMap((f) => [...when(f.name !== f.key, `    #[serde(rename = ${q(f.key)})]`), `    pub ${f.name}: ${f.type},`]);
    return `#[derive(Debug, Serialize, Deserialize)]\npub struct ${d.name} {\n${lines.join('\n')}\n}`;
  },
  alias: (name, type) => `pub type ${name} = ${type};`,
  header: () => 'use serde::{Deserialize, Serialize};',
};

const STRATEGIES: Record<Lang, Strategy> = {
  go: goStrategy,
  'python-dataclass': pyDataclass,
  'python-typeddict': pyTypedDict,
  'java-record': javaRecord,
  'java-class': javaClass,
  kotlin,
  csharp,
  rust,
};

// ---------------- emissione ----------------

class Emitter {
  readonly decls: Decl[] = [];
  private readonly used = new Set<string>();
  private readonly bySig = new Map<string, string>();
  private readonly stack: Decl[] = [];
  /** Alias della radice quando non è un oggetto (array). */
  aliasLine = '';

  constructor(
    private readonly o: Options,
    private readonly s: Strategy,
  ) {}

  private alloc(base: string): string {
    let name = this.s.reserved.has(base) ? base + 'Type' : base;
    const first = name;
    for (let i = 2; this.used.has(name); i++) name = first + i;
    this.used.add(name);
    return name;
  }

  root(slot: Slot): void {
    const base = typeBase(this.o.rootName.trim() === '' ? 'Root' : this.o.rootName);
    if (slot.ty?.k === 'object') {
      this.declare(slot.ty, base);
      return;
    }
    const name = this.alloc(base);
    this.aliasLine = this.s.alias(name, this.render({ ty: slot.ty, nullable: false }, name, false));
  }

  private render(slot: Slot, base: string, inList: boolean): string {
    const t = slot.ty;
    if (!t) return this.s.any;
    let text: string;
    switch (t.k) {
      case 'prim':
        text = this.s.prim(t.p, slot.nullable || inList);
        break;
      case 'any':
        text = this.s.any;
        break;
      case 'array':
        text = this.s.list(t.el ? this.render(t.el, singularize(base), true) : this.s.any);
        break;
      case 'object':
        text = t.props.size === 0 ? this.s.emptyObject : this.declare(t, base);
        break;
    }
    return slot.nullable ? this.s.nullable(text, t) : text;
  }

  private declare(n: ObjTy, base: string): string {
    const key = `${base}\u0000${signature({ ty: n, nullable: false })}`;
    const known = this.bySig.get(key);
    if (known) {
      this.stack.at(-1)?.deps.add(known);
      return known;
    }
    const name = this.alloc(base);
    this.bySig.set(key, name);
    this.stack.at(-1)?.deps.add(name);
    const decl: Decl = { name, fields: [], deps: new Set() };
    this.decls.push(decl);
    this.stack.push(decl);
    const taken = new Set<string>();
    for (const [key2, p] of n.props) {
      const optional = p.optional && this.o.optional;
      const nullable = p.slot.nullable || (optional && this.s.optionalIsNullable);
      const type = this.render({ ty: p.slot.ty, nullable }, typeBase(key2), false);
      const fn = this.s.fieldName(key2);
      let fname = fn ?? key2;
      if (fn !== null) for (let i = 2; taken.has(fname); i++) fname = fn + i;
      taken.add(fname);
      decl.fields.push({ key: key2, name: fname, type, optional, nullable: p.slot.ty && p.slot.ty.k !== 'any' ? nullable : false });
    }
    this.stack.pop();
    decl.deps.delete(name);
    return name;
  }

  /** Dichiarazioni nell'ordine finale: i linguaggi che valutano i tipi a runtime (Python) vogliono le dipendenze prima. */
  ordered(): Decl[] {
    if (!this.o.lang.startsWith('python')) return this.decls;
    const byName = new Map(this.decls.map((d) => [d.name, d]));
    const out: Decl[] = [];
    const seen = new Set<string>();
    const visit = (d: Decl): void => {
      if (seen.has(d.name)) return;
      seen.add(d.name);
      for (const dep of d.deps) {
        const x = byName.get(dep);
        if (x) visit(x);
      }
      out.push(d);
    };
    this.decls.forEach(visit);
    return out;
  }
}

export function jsonToCode(text: string, options: Partial<Options> = {}): Result {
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
  if (value === null || typeof value !== 'object') return { ok: false, error: 'scalarRoot' };
  let slot: Slot;
  try {
    slot = infer(value, 0);
  } catch {
    return { ok: false, error: 'tooDeep' };
  }
  const s = STRATEGIES[o.lang];
  const em = new Emitter(o, s);
  em.root(slot);
  const decls = em.ordered();
  const body = [...decls.map((d) => s.decl(d)), ...(em.aliasLine ? [em.aliasLine] : [])].join('\n\n');
  const head = s.header(body);
  return { ok: true, code: head ? `${head}\n\n${body}` : body, declarations: decls.length + (em.aliasLine ? 1 : 0) };
}
