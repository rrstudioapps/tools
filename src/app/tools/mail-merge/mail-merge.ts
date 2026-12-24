// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Stampa unione: modello con {{campo}}, {{campo|predefinito}} e {{#if condizione}}…{{else}}…{{/if}},
 * applicato a ogni riga di un CSV. Nessuna valutazione di codice: il modello diventa un albero.
 */
import { parseDecimal } from '../../shared/decimal';
import { safeFileName } from '../../shared/download';

export const MAX_ROWS = 5000;
export const MAX_CSV = 2_000_000;
export const MAX_TEMPLATE = 50_000;
export const MAX_OUTPUT = 10_000_000;
export const MAX_DEPTH = 10;
export const MAX_CONDITION = 300;
export const MAX_PRINT = 500;

export type Operator = 'truthy' | 'falsy' | '==' | '!=' | '>' | '<' | '>=' | '<=' | 'contains';

export interface Condition {
  field: string;
  op: Operator;
  value: string;
}

export type Node =
  | { type: 'text'; text: string }
  | { type: 'field'; name: string; fallback: string | null; raw: string }
  | { type: 'if'; condition: Condition; then: Node[]; else: Node[] };

export type TemplateErrorCode = 'unclosed' | 'strayElse' | 'strayEnd' | 'badCondition' | 'unknownTag' | 'tooDeep';

export interface TemplateError {
  code: TemplateErrorCode;
  line: number;
}

export type Parsed = { ok: true; nodes: Node[] } | { ok: false; error: TemplateError };

const QUOTED = /^(?:"(.*)"|'(.*)'|“(.*)”|«(.*)»|‘(.*)’)$/;
const NUMBER = /^[-+]?\d+(?:[.,]\d+)?$/;

/** «campo», «!campo», «campo == "x"», «campo > 10», «campo contains "x"». */
export function parseCondition(source: string): Condition | null {
  const text = source.trim();
  // il limite evita che la ricerca dell'operatore rallenti su testi enormi
  if (!text || text.length > MAX_CONDITION) return null;
  const m = /^(.+?)\s*(==|!=|>=|<=|>|<|\s+contains\s+)\s*(.*)$/i.exec(text);
  if (!m) {
    const negated = text.startsWith('!');
    const field = (negated ? text.slice(1) : text).trim();
    if (!field || /[="'<>]/.test(field)) return null;
    return { field, op: negated ? 'falsy' : 'truthy', value: '' };
  }
  const field = m[1].trim();
  const raw = m[3].trim();
  const quoted = QUOTED.exec(raw);
  if (!field || field.startsWith('!') || (!quoted && !NUMBER.test(raw))) return null;
  const value = quoted ? (quoted.slice(1).find((g) => g !== undefined) ?? '') : raw;
  return { field, op: m[2].trim().toLowerCase() as Operator, value };
}

/** Le righe che contengono solo un'etichetta di blocco non lasciano righe vuote nel risultato. */
function trimBlockLines(template: string): string {
  return template.replace(/\r\n?/g, '\n').replace(/^[ \t]*(\{\{[ \t]*(?:#if\b[^{}\n]*|(?:else|\/if)[ \t]*)\}\})[ \t]*(?:\n|$)/gm, '$1');
}

export function parseTemplate(template: string): Parsed {
  const source = template.replace(/\r\n?/g, '\n');
  // le posizioni delle righe si calcolano sul modello originale: stesse etichette, stesso ordine
  const lineOf = [...source.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => source.slice(0, m.index).split('\n').length);
  const text = trimBlockLines(template);

  interface Frame {
    node: Extract<Node, { type: 'if' }>;
    inElse: boolean;
    line: number;
  }
  const root: Node[] = [];
  const stack: Frame[] = [];
  const target = (): Node[] => {
    const top = stack[stack.length - 1];
    return !top ? root : top.inElse ? top.node.else : top.node.then;
  };
  const fail = (code: TemplateErrorCode, line: number): Parsed => ({ ok: false, error: { code, line } });

  let last = 0;
  let index = 0;
  for (const m of text.matchAll(/\{\{([^{}]*)\}\}/g)) {
    if (m.index > last) target().push({ type: 'text', text: text.slice(last, m.index) });
    last = m.index + m[0].length;
    const line = lineOf[index++] ?? 1;
    const tag = m[1].trim();
    if (/^#if(\s|$)/.test(tag)) {
      const condition = parseCondition(tag.slice(3));
      if (!condition) return fail('badCondition', line);
      if (stack.length >= MAX_DEPTH) return fail('tooDeep', line);
      const node: Extract<Node, { type: 'if' }> = { type: 'if', condition, then: [], else: [] };
      target().push(node);
      stack.push({ node, inElse: false, line });
    } else if (tag === 'else') {
      const top = stack[stack.length - 1];
      if (!top || top.inElse) return fail('strayElse', line);
      top.inElse = true;
    } else if (tag === '/if') {
      if (!stack.pop()) return fail('strayEnd', line);
    } else if (/^[#/]/.test(tag)) {
      return fail('unknownTag', line);
    } else {
      const pipe = tag.indexOf('|');
      const name = (pipe < 0 ? tag : tag.slice(0, pipe)).trim();
      if (!name) target().push({ type: 'text', text: m[0] });
      else target().push({ type: 'field', name, fallback: pipe < 0 ? null : tag.slice(pipe + 1).trim(), raw: m[0] });
    }
  }
  if (stack.length) return fail('unclosed', stack[stack.length - 1].line);
  if (last < text.length) target().push({ type: 'text', text: text.slice(last) });
  return { ok: true, nodes: root };
}

/** Nomi dei campi usati nel modello (anche nelle condizioni), senza ripetizioni. */
export function usedFields(nodes: readonly Node[]): string[] {
  const found = new Map<string, string>();
  const add = (name: string) => {
    if (!found.has(name.toLowerCase())) found.set(name.toLowerCase(), name);
  };
  const walk = (list: readonly Node[]) => {
    for (const n of list) {
      if (n.type === 'field') add(n.name);
      else if (n.type === 'if') {
        add(n.condition.field);
        walk(n.then);
        walk(n.else);
      }
    }
  };
  walk(nodes);
  return [...found.values()];
}

/** Valori di una riga, con le chiavi in minuscolo: i nomi dei campi non distinguono le maiuscole. */
export type Row = ReadonlyMap<string, string>;

type Lang = 'it' | 'en';

export function test(c: Condition, row: Row, lang: Lang): boolean {
  const actual = (row.get(c.field.toLowerCase()) ?? '').trim();
  const wanted = c.value.trim();
  switch (c.op) {
    case 'truthy':
      return actual !== '';
    case 'falsy':
      return actual === '';
    case '==':
      return actual.toLowerCase() === wanted.toLowerCase();
    case '!=':
      return actual.toLowerCase() !== wanted.toLowerCase();
    case 'contains':
      return actual.toLowerCase().includes(wanted.toLowerCase());
    default: {
      let diff: number;
      const iso = /^\d{4}-\d{2}-\d{2}$/;
      if (iso.test(actual) && iso.test(wanted)) diff = actual < wanted ? -1 : actual > wanted ? 1 : 0;
      else {
        const a = parseDecimal(actual.replace(/[€$£]/g, ''), lang);
        // il valore scritto nel modello accetta virgola o punto, senza migliaia
        const b = Number(wanted.replace(',', '.'));
        if (a === null || wanted === '' || !Number.isFinite(b)) return false;
        diff = a - b;
      }
      return c.op === '>' ? diff > 0 : c.op === '<' ? diff < 0 : c.op === '>=' ? diff >= 0 : diff <= 0;
    }
  }
}

export function render(nodes: readonly Node[], row: Row, lang: Lang, escape: (s: string) => string = (s) => s): string {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') out += n.text;
    else if (n.type === 'if') out += render(test(n.condition, row, lang) ? n.then : n.else, row, lang, escape);
    else {
      const value = row.get(n.name.toLowerCase());
      if (value !== undefined && value.trim() !== '') out += escape(value);
      else if (n.fallback !== null) out += escape(n.fallback);
      // un campo che non esiste resta visibile, così si nota l'errore
      else if (value === undefined) out += n.raw;
    }
  }
  return out;
}

export interface Table {
  headers: string[];
  rows: Row[];
  /** Righe oltre il limite, scartate. */
  dropped: number;
}

/** Prima riga = nomi dei campi (mai vuoti né ripetuti), le altre = dati. */
export function toTable(data: readonly (readonly string[])[], fallback: string): Table {
  const used = new Set<string>();
  const headers = (data[0] ?? []).map((cell, i) => {
    const base = cell.trim() || `${fallback} ${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`;
    used.add(name.toLowerCase());
    return name;
  });
  const body = data.slice(1);
  const rows = body.slice(0, MAX_ROWS).map((r) => new Map(headers.map((h, i) => [h.toLowerCase(), r[i] ?? ''])));
  return { headers, rows, dropped: body.length - rows.length };
}

export function unknownFields(nodes: readonly Node[], headers: readonly string[]): string[] {
  const known = new Set(headers.map((h) => h.toLowerCase()));
  return usedFields(nodes).filter((f) => !known.has(f.toLowerCase()));
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const EXTENSIONS = ['txt', 'md', 'html'] as const;
export type Extension = (typeof EXTENSIONS)[number];

/** Un documento per riga; null se il totale supera il limite. Nei file HTML i valori sono codificati. */
export function merge(nodes: readonly Node[], rows: readonly Row[], lang: Lang, ext: Extension): string[] | null {
  const escape = ext === 'html' ? escapeHtml : undefined;
  const out: string[] = [];
  let total = 0;
  for (const row of rows) {
    const doc = render(nodes, row, lang, escape);
    total += doc.length;
    if (total > MAX_OUTPUT) return null;
    out.push(doc);
  }
  return out;
}

export const SEPARATORS = ['blank', 'rule', 'page'] as const;
export type Separator = (typeof SEPARATORS)[number];
const GLUE: Record<Separator, string> = { blank: '\n\n', rule: '\n\n---\n\n', page: '\n\f' };

export function joinDocuments(documents: readonly string[], separator: Separator): string {
  return documents.map((d) => d.replace(/\n+$/, '')).join(GLUE[separator]);
}

/**
 * Nomi dei file: il modello del nome usa gli stessi campi; se resta vuoto vale «base-001».
 * Mai percorsi né doppioni (senza distinguere le maiuscole).
 */
export function fileNames(pattern: readonly Node[], rows: readonly Row[], lang: Lang, ext: Extension, base: string): string[] {
  const used = new Set<string>();
  const width = Math.max(3, String(rows.length).length);
  return rows.map((row, i) => {
    const fallback = `${base}-${String(i + 1).padStart(width, '0')}`;
    const name = safeFileName(render(pattern, row, lang).slice(0, 80), fallback);
    let unique = name;
    for (let n = 2; used.has(unique.toLowerCase()); n++) unique = `${name}-${n}`;
    used.add(unique.toLowerCase());
    return `${unique}.${ext}`;
  });
}
