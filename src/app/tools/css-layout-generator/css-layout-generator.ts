// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Generatore di layout CSS Grid e Flexbox: dalle impostazioni al codice CSS, all'HTML e agli stili dell'anteprima.
 * Logica pura, senza Angular: ogni valore che finisce nel codice è validato (parole chiave ammesse, numeri limitati,
 * template di tracce con soli caratteri CSS innocui).
 */

export type Mode = 'grid' | 'flex';
/** `auto`: la proprietà non si scrive (tracce implicite); `count`: `repeat(n, 1fr)`; `template`: testo libero (`1fr 2fr`, `repeat(auto-fit, minmax(160px, 1fr))`). */
export type TrackMode = 'auto' | 'count' | 'template';

export interface Tracks {
  mode: TrackMode;
  count: number;
  template: string;
}

export interface FlexItem {
  grow: number;
  shrink: number;
  basis: string;
}

export interface Options {
  mode: Mode;
  /** Numero di elementi nell'anteprima (ignorato in Grid quando ci sono aree con nome: un elemento per area). */
  count: number;
  gap: number;
  columnGap: number;
  cols: Tracks;
  rows: Tracks;
  /** Aree Grid: una riga di testo per riga della griglia, nomi separati da spazi, `.` per la cella vuota. Vuoto = nessuna area. */
  areas: string;
  justifyItems: string;
  alignItems: string;
  justifyContent: string;
  alignContent: string;
  direction: string;
  wrap: string;
  /** Valori di grow/shrink/basis comuni a tutti gli elementi Flex. */
  item: FlexItem;
  /** Eccezioni per singolo elemento (indice da 1). */
  overrides: Record<number, FlexItem>;
}

export const MAX_COUNT = 24;
export const MAX_GAP = 200;
export const MAX_TRACKS = 12;
export const MAX_TEMPLATE = 200;
export const MAX_AREA_SIDE = 12;

export const GRID_JUSTIFY_ITEMS = ['normal', 'start', 'end', 'center', 'stretch'] as const;
export const GRID_ALIGN_ITEMS = ['normal', 'start', 'end', 'center', 'stretch', 'baseline'] as const;
export const GRID_CONTENT = ['normal', 'start', 'end', 'center', 'stretch', 'space-between', 'space-around', 'space-evenly'] as const;
export const FLEX_JUSTIFY = ['normal', 'flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly'] as const;
export const FLEX_ALIGN_ITEMS = ['normal', 'flex-start', 'flex-end', 'center', 'stretch', 'baseline'] as const;
export const FLEX_ALIGN_CONTENT = ['normal', 'flex-start', 'flex-end', 'center', 'stretch', 'space-between', 'space-around', 'space-evenly'] as const;
export const DIRECTIONS = ['row', 'row-reverse', 'column', 'column-reverse'] as const;
export const WRAPS = ['nowrap', 'wrap', 'wrap-reverse'] as const;

export const DEFAULT_ITEM: FlexItem = { grow: 0, shrink: 1, basis: 'auto' };

export const DEFAULT_OPTIONS: Options = {
  mode: 'grid',
  count: 6,
  gap: 16,
  columnGap: 16,
  cols: { mode: 'count', count: 3, template: '1fr 2fr' },
  rows: { mode: 'auto', count: 2, template: 'auto 1fr' },
  areas: '',
  justifyItems: 'normal',
  alignItems: 'normal',
  justifyContent: 'normal',
  alignContent: 'normal',
  direction: 'row',
  wrap: 'nowrap',
  item: { ...DEFAULT_ITEM },
  overrides: {},
};

export type LayoutError = 'count' | 'gap' | 'cols' | 'rows' | 'areasShape' | 'areasName' | 'areasRect' | 'areasTooBig' | 'basis' | 'grow';

export interface RenderedItem {
  label: string;
  /** Nome di classe aggiuntivo (aree con nome, eccezioni Flex) oppure ''. */
  extraClass: string;
  /** Stile in linea dell'anteprima (proprietà → valore). */
  style: Record<string, string>;
}

export type Result =
  | { ok: true; css: string; html: string; container: Record<string, string>; items: RenderedItem[] }
  | { ok: false; error: LayoutError };

// ---------------- validazione ----------------

const TEMPLATE_CHARS = /^[A-Za-z0-9\s()[\].,%\-+*/_]+$/;
const BASIS = /^(auto|content|0|\d{1,5}(\.\d{1,3})?(px|%|rem|em|ch|vw|vh))$/;
const AREA_NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;
/** Parole che CSS non accetta come nome di area (`grid-area: auto` significa altro). */
const RESERVED_NAMES = new Set(['auto', 'span', 'initial', 'inherit', 'unset', 'revert', 'revert-layer', 'default']);

/** Un template di tracce è accettato se ha solo caratteri CSS innocui e parentesi bilanciate. */
export function isValidTemplate(text: string): boolean {
  const t = text.trim();
  // `/*` aprirebbe un commento e si mangerebbe il resto del CSS
  if (t === '' || t.length > MAX_TEMPLATE || !TEMPLATE_CHARS.test(t) || t.includes('/*')) return false;
  let depth = 0;
  let line = false;
  for (const c of t) {
    if (c === '(') depth++;
    else if (c === ')' && --depth < 0) return false;
    else if (c === '[' || c === ']') {
      // nomi di linea `[inizio]`: non si annidano
      if (line === (c === '[')) return false;
      line = !line;
    }
  }
  return depth === 0 && !line;
}

export function isValidBasis(text: string): boolean {
  return BASIS.test(text.trim());
}

const clampInt = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.floor(Number.isFinite(n) ? n : min)));

// ---------------- aree Grid ----------------

export type AreaParse = { ok: true; rows: string[][]; names: string[] } | { ok: false; error: 'areasShape' | 'areasName' | 'areasRect' | 'areasTooBig' };

/** Legge il testo delle aree: righe uguali, nomi validi, ogni area un rettangolo. */
export function parseAreas(text: string): AreaParse {
  const rows = text
    .split('\n')
    .map((l) => l.trim().split(/\s+/).filter(Boolean))
    .filter((r) => r.length > 0);
  if (rows.length === 0) return { ok: false, error: 'areasShape' };
  const width = rows[0].length;
  if (rows.length > MAX_AREA_SIDE || width > MAX_AREA_SIDE) return { ok: false, error: 'areasTooBig' };
  if (rows.some((r) => r.length !== width)) return { ok: false, error: 'areasShape' };
  const cells = new Map<string, [number, number][]>();
  const names: string[] = [];
  for (const [y, row] of rows.entries()) {
    for (const [x, name] of row.entries()) {
      if (name === '.') continue;
      if (!AREA_NAME.test(name) || RESERVED_NAMES.has(name.toLowerCase()) || name.length > 30) return { ok: false, error: 'areasName' };
      if (!cells.has(name)) {
        cells.set(name, []);
        names.push(name);
      }
      cells.get(name)!.push([x, y]);
    }
  }
  if (names.length > MAX_COUNT) return { ok: false, error: 'areasTooBig' };
  for (const list of cells.values()) {
    const xs = list.map((c) => c[0]);
    const ys = list.map((c) => c[1]);
    const area = (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1);
    if (area !== list.length) return { ok: false, error: 'areasRect' };
  }
  return { ok: true, rows, names };
}

// ---------------- generazione ----------------

/** Controllo del browser (`CSS.supports`): assente nel prerender e nei test. */
export type Supports = (property: string, value: string) => boolean;

/**
 * Valore di un campo numerico; `fallback` se vuoto o non valido. Il campo è vuoto anche mentre si scrive («0.»):
 * in quel caso non va riscritto con il minimo.
 */
export function fieldNumber(raw: string, min: number, max: number, fallback: number, integer = false): number {
  const v = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, integer ? Math.round(v) : v));
}

/** Eccezioni Flex in una stringa per il link: `2:3,1,auto;4:0,0,100px`. */
export function encodeOverrides(overrides: Record<number, FlexItem>): string {
  return Object.entries(overrides)
    .map(([n, f]) => `${n}:${f.grow},${f.shrink},${f.basis.trim()}`)
    .join(';');
}

/** Inverso di `encodeOverrides`: le voci non valide si scartano. */
export function decodeOverrides(text: string): Record<number, FlexItem> {
  const out: Record<number, FlexItem> = {};
  for (const part of text.split(';')) {
    const m = /^(\d{1,2}):([\d.]+),([\d.]+),(.+)$/.exec(part);
    if (!m) continue;
    const n = Number(m[1]);
    const item = { grow: Number(m[2]), shrink: Number(m[3]), basis: m[4] };
    if (n >= 1 && n <= MAX_COUNT && !checkItem(item)) out[n] = item;
  }
  return out;
}

function tracks(t: Tracks, auto: number | null, property: string, supports?: Supports): string | null | 'invalid' {
  if (t.mode === 'auto') return auto === null ? null : `repeat(${auto}, 1fr)`;
  if (t.mode === 'count') return `repeat(${auto ?? clampInt(t.count, 1, MAX_TRACKS)}, 1fr)`;
  if (!isValidTemplate(t.template)) return 'invalid';
  const value = t.template.trim().replace(/\s+/g, ' ');
  return !supports || supports(property, value) ? value : 'invalid';
}

function flexValue(f: FlexItem): string {
  return `${f.grow} ${f.shrink} ${f.basis.trim()}`;
}

const isDefaultItem = (f: FlexItem): boolean => f.grow === 0 && f.shrink === 1 && f.basis.trim() === 'auto';

export function checkItem(f: FlexItem): LayoutError | null {
  if (!Number.isFinite(f.grow) || !Number.isFinite(f.shrink) || f.grow < 0 || f.shrink < 0 || f.grow > 100 || f.shrink > 100) return 'grow';
  return isValidBasis(f.basis) ? null : 'basis';
}

function gapValue(row: number, col: number): string | null {
  if (row === 0 && col === 0) return null;
  return row === col ? `${row}px` : `${row}px ${col}px`;
}

/** Costruisce codice e anteprima. Restituisce l'errore della prima impostazione non valida. */
export function generate(options: Partial<Options>, supports?: Supports): Result {
  const o: Options = { ...DEFAULT_OPTIONS, ...options };
  if (!Number.isFinite(o.count) || o.count < 1 || o.count > MAX_COUNT) return { ok: false, error: 'count' };
  const count = Math.floor(o.count);
  if (![o.gap, o.columnGap].every((g) => Number.isFinite(g) && g >= 0 && g <= MAX_GAP)) return { ok: false, error: 'gap' };
  const gap = gapValue(Math.round(o.gap), Math.round(o.columnGap));

  const decl: [string, string][] = [];
  let itemLabels: string[] = Array.from({ length: count }, (_, i) => String(i + 1));
  const rendered: RenderedItem[] = [];
  const itemRules: string[] = [];
  let areaLines: string[] = [];

  if (o.mode === 'grid') {
    let areaRows: string[][] | null = null;
    if (o.areas.trim() !== '') {
      const a = parseAreas(o.areas);
      if (!a.ok) return { ok: false, error: a.error };
      areaRows = a.rows;
      itemLabels = a.names;
    }
    const cols = tracks(o.cols, areaRows ? areaRows[0].length : null, 'grid-template-columns', supports);
    if (cols === 'invalid') return { ok: false, error: 'cols' };
    const rows = tracks(o.rows, areaRows && o.rows.mode === 'count' ? areaRows.length : null, 'grid-template-rows', supports);
    if (rows === 'invalid') return { ok: false, error: 'rows' };
    decl.push(['display', 'grid']);
    if (cols) decl.push(['grid-template-columns', cols]);
    if (rows) decl.push(['grid-template-rows', rows]);
    if (areaRows) {
      areaLines = areaRows.map((r) => `"${r.join(' ')}"`);
      decl.push(['grid-template-areas', areaLines.join(' ')]);
    }
    if (gap) decl.push(['gap', gap]);
    if (o.justifyItems !== 'normal') decl.push(['justify-items', o.justifyItems]);
    if (o.alignItems !== 'normal') decl.push(['align-items', o.alignItems]);
    if (o.justifyContent !== 'normal') decl.push(['justify-content', o.justifyContent]);
    if (o.alignContent !== 'normal') decl.push(['align-content', o.alignContent]);
    for (const label of itemLabels) {
      if (areaRows) {
        itemRules.push(`.item-${label} {\n  grid-area: ${label};\n}`);
        rendered.push({ label, extraClass: `item-${label}`, style: { 'grid-area': label } });
      } else rendered.push({ label, extraClass: '', style: {} });
    }
  } else {
    const base = checkItem(o.item);
    if (base) return { ok: false, error: base };
    for (const f of Object.values(o.overrides)) {
      const e = checkItem(f);
      if (e) return { ok: false, error: e };
    }
    decl.push(['display', 'flex']);
    if (o.direction !== 'row') decl.push(['flex-direction', o.direction]);
    if (o.wrap !== 'nowrap') decl.push(['flex-wrap', o.wrap]);
    if (gap) decl.push(['gap', gap]);
    if (o.justifyContent !== 'normal') decl.push(['justify-content', o.justifyContent]);
    if (o.alignItems !== 'normal') decl.push(['align-items', o.alignItems]);
    if (o.alignContent !== 'normal') decl.push(['align-content', o.alignContent]);
    if (!isDefaultItem(o.item)) itemRules.push(`.item {\n  flex: ${flexValue(o.item)};\n}`);
    for (const [i, label] of itemLabels.entries()) {
      const ov = o.overrides[i + 1];
      if (ov) itemRules.push(`.item-${label} {\n  flex: ${flexValue(ov)};\n}`);
      const f = ov ?? o.item;
      rendered.push({ label, extraClass: ov ? `item-${label}` : '', style: isDefaultItem(f) ? {} : { flex: flexValue(f) } });
    }
  }

  const containerStyle = Object.fromEntries(decl);
  const body = decl
    .map(([k, v]) => (k === 'grid-template-areas' ? `  ${k}:\n${areaLines.map((r) => `    ${r}`).join('\n')};` : `  ${k}: ${v};`))
    .join('\n');
  const css = [`.container {\n${body}\n}`, ...itemRules].join('\n\n');
  const lines = rendered.map((r) => `  <div class="${r.extraClass ? 'item ' + r.extraClass : 'item'}">${r.label}</div>`);
  const html = `<div class="container">\n${lines.join('\n')}\n</div>`;
  return { ok: true, css, html, container: containerStyle, items: rendered };
}
