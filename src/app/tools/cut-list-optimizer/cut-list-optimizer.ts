// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Ottimizzazione del taglio di barre (1D) e pannelli (2D, tagli a ghigliottina). È un'euristica: prova varie strategie
 * (ordine dei pezzi, direzione del taglio, scelta del materiale) e tiene la migliore. Le misure interne sono in
 * centesimi interi. La lama è gestita gonfiando di una lama pezzi e materiale: due pezzi distano così almeno `kerf`
 * e l'ultimo può finire sul bordo. Le barre sono pannelli di altezza fittizia 1.
 */

export type CutMode = 'bar' | 'sheet';

export const SCALE = 100;
export const LIMITS = { pieces: 400, pieceLines: 100, stockLines: 10, stockQty: 1000, size: 100_000, kerf: 100, text: 4000, label: 40 } as const;

export interface PieceLine {
  w: number;
  h: number;
  qty: number;
  label: string;
  rotate: boolean;
}

export interface StockLine {
  w: number;
  h: number;
  /** Infinity se la quantità non è indicata. */
  qty: number;
  label: string;
}

export type CutErrorCode = 'syntax' | 'size' | 'qty' | 'empty' | 'lines' | 'pieces' | 'kerf';
export interface CutError {
  where: 'pieces' | 'stock' | 'kerf';
  code: CutErrorCode;
  /** Numero di riga (da 1); 0 se riguarda l'intero campo. */
  line: number;
}

export interface Placement {
  /** Indice della riga del pezzo. */
  piece: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Sheet {
  stock: number;
  placements: Placement[];
  offcuts: Rect[];
}

export interface Unplaced {
  piece: number;
  count: number;
  /** size: non sta in nessun materiale; stock: il materiale disponibile è finito. */
  reason: 'size' | 'stock';
}

export interface Plan {
  sheets: Sheet[];
  unplaced: Unplaced[];
  usedArea: number;
  stockArea: number;
}

const NUM = "([\\d.,']+)";
const BAR_LINE = new RegExp(`^${NUM}(?:[\\s;]+(\\d+)(?=$|[\\s;]))?(?:[\\s;]+(.*))?$`);
const SHEET_LINE = new RegExp(`^${NUM}(?:\\s*[x×*]\\s*|[\\s;]+)${NUM}(?:[\\s;]+(\\d+)(?=$|[\\s;]))?(?:[\\s;]+(.*))?$`, 'i');

/** Misura digitata → centesimi interi; null se non valida o fuori dai limiti. */
export function parseSize(text: string, parse: (s: string) => number | null): number | null {
  const n = parse(text);
  if (n === null) return null;
  const c = Math.round(n * SCALE);
  return c >= 1 && c <= LIMITS.size * SCALE ? c : null;
}

interface Line {
  w: number;
  h: number;
  qty: number | null;
  label: string;
  fixed: boolean;
}

function parseLines(text: string, mode: CutMode, where: 'pieces' | 'stock', parse: (s: string) => number | null, errors: CutError[]): Line[] {
  const out: Line[] = [];
  const max = where === 'pieces' ? LIMITS.pieceLines : LIMITS.stockLines;
  const rows = text.split(/\r?\n/);
  for (let i = 0; i < rows.length; i++) {
    let row = rows[i].trim();
    if (!row) continue;
    const fixed = where === 'pieces' && row.endsWith('!');
    if (fixed) row = row.slice(0, -1).trim();
    const fail = (code: CutErrorCode) => errors.push({ where, code, line: i + 1 });
    if (out.length >= max) {
      fail('lines');
      break;
    }
    const m = (mode === 'bar' ? BAR_LINE : SHEET_LINE).exec(row);
    if (!m) {
      fail('syntax');
      continue;
    }
    const sizes = mode === 'bar' ? [m[1]] : [m[1], m[2]];
    const qtyText = m[sizes.length + 1];
    const label = (m[sizes.length + 2] ?? '').trim();
    // senza quantità, un'etichetta che inizia con un numero sarebbe quasi certamente una quantità scritta male
    if (qtyText === undefined && /^([x×*]\s*)?\d+([.,]\d+)?($|[\s;])/i.test(label)) {
      fail('qty');
      continue;
    }
    const w = parseSize(sizes[0], parse);
    const h = mode === 'bar' ? 1 : parseSize(sizes[1], parse);
    if (w === null || h === null) {
      fail('size');
      continue;
    }
    const qty = qtyText === undefined ? null : Number(qtyText);
    const maxQty = where === 'pieces' ? LIMITS.pieces : LIMITS.stockQty;
    if (qty !== null && (qty < 1 || qty > maxQty)) {
      fail('qty');
      continue;
    }
    out.push({ w, h, qty, label: label.slice(0, LIMITS.label), fixed });
  }
  if (out.length === 0 && !errors.some((e) => e.where === where)) errors.push({ where, code: 'empty', line: 0 });
  return out;
}

export interface CutInput {
  mode: CutMode;
  pieces: string;
  stock: string;
  kerf: string;
  rotate: boolean;
}

export interface Job {
  mode: CutMode;
  pieces: PieceLine[];
  stock: StockLine[];
  kerf: number;
}

export function parseJob(input: CutInput, parse: (s: string) => number | null): { ok: true; job: Job } | { ok: false; errors: CutError[] } {
  const errors: CutError[] = [];
  const pieces = parseLines(input.pieces, input.mode, 'pieces', parse, errors).map((l) => ({
    w: l.w,
    h: l.h,
    qty: l.qty ?? 1,
    label: l.label,
    rotate: input.mode === 'sheet' && input.rotate && !l.fixed,
  }));
  const stock = parseLines(input.stock, input.mode, 'stock', parse, errors).map((l) => ({ w: l.w, h: l.h, qty: l.qty ?? Infinity, label: l.label }));
  let kerf = 0;
  if (input.kerf.trim()) {
    const k = parse(input.kerf);
    if (k === null || k < 0 || k > LIMITS.kerf) errors.push({ where: 'kerf', code: 'kerf', line: 0 });
    else kerf = Math.round(k * SCALE);
  }
  if (pieces.reduce((s, p) => s + p.qty, 0) > LIMITS.pieces) errors.push({ where: 'pieces', code: 'pieces', line: 0 });
  return errors.length ? { ok: false, errors } : { ok: true, job: { mode: input.mode, pieces, stock, kerf } };
}

interface Item {
  piece: number;
  w: number;
  h: number;
  rotate: boolean;
}

type Split = 'h' | 'v' | 'big';

interface Fill {
  placed: { item: Item; at: Placement }[];
  free: Rect[];
  area: number;
}

/** Riempie un solo foglio con i pezzi nell'ordine dato (best area fit sui ritagli liberi). */
function fill(stock: StockLine, items: readonly Item[], split: Split, kerf: number): Fill {
  const free: Rect[] = [{ x: 0, y: 0, w: stock.w + kerf, h: stock.h + kerf }];
  const placed: Fill['placed'] = [];
  // i ritagli possono solo rimpicciolirsi: una misura che non è entrata non entrerà più in questo foglio
  const failed = new Set<string>();
  let area = 0;
  for (const item of items) {
    const key = `${item.w} ${item.h} ${item.rotate}`;
    if (failed.has(key)) continue;
    let best: { i: number; rotated: boolean; rest: number; side: number } | null = null;
    for (let i = 0; i < free.length; i++) {
      const f = free[i];
      for (const rotated of item.rotate && item.w !== item.h ? [false, true] : [false]) {
        const pw = (rotated ? item.h : item.w) + kerf;
        const ph = (rotated ? item.w : item.h) + kerf;
        if (pw > f.w || ph > f.h) continue;
        const rest = f.w * f.h - pw * ph;
        const side = Math.min(f.w - pw, f.h - ph);
        if (!best || rest < best.rest || (rest === best.rest && side < best.side)) best = { i, rotated, rest, side };
      }
    }
    if (!best) {
      failed.add(key);
      continue;
    }
    const f = free[best.i];
    const w = best.rotated ? item.h : item.w;
    const h = best.rotated ? item.w : item.h;
    const pw = w + kerf;
    const ph = h + kerf;
    const lw = f.w - pw;
    const lh = f.h - ph;
    // taglio orizzontale: il ritaglio sotto prende tutta la larghezza; verticale: quello a destra tutta l'altezza
    const horizontal = split === 'h' || (split === 'big' && f.w * lh >= lw * f.h);
    const right: Rect = { x: f.x + pw, y: f.y, w: lw, h: horizontal ? ph : f.h };
    const below: Rect = { x: f.x, y: f.y + ph, w: horizontal ? f.w : pw, h: lh };
    free.splice(best.i, 1, ...[right, below].filter((r) => r.w > kerf && r.h > kerf));
    placed.push({ item, at: { piece: item.piece, x: f.x, y: f.y, w, h, rotated: best.rotated } });
    area += w * h;
  }
  return { placed, free, area };
}

const sheetArea = (s: StockLine): number => s.w * s.h;
const toSheet = (stock: number, f: Fill, kerf: number): Sheet => ({
  stock,
  placements: f.placed.map((p) => p.at),
  offcuts: f.free.map((r) => ({ x: r.x, y: r.y, w: r.w - kerf, h: r.h - kerf })),
});

interface Attempt {
  sheets: Sheet[];
  rest: Item[];
  stockArea: number;
  offcut: number;
}

function attempt(job: Job, order: readonly Item[], split: Split, preferRatio: boolean): Attempt {
  const left = job.stock.map((s) => s.qty);
  const filled: { stock: number; fill: Fill }[] = [];
  let rest = [...order];
  while (rest.length) {
    let best: { stock: number; fill: Fill; score: number } | null = null;
    for (let s = 0; s < job.stock.length; s++) {
      if (left[s] < 1) continue;
      const f = fill(job.stock[s], rest, split, job.kerf);
      if (!f.placed.length) continue;
      const score = preferRatio ? f.area / sheetArea(job.stock[s]) : f.area;
      if (!best || score > best.score || (score === best.score && sheetArea(job.stock[s]) < sheetArea(job.stock[best.stock]))) {
        best = { stock: s, fill: f, score };
      }
    }
    if (!best) break;
    left[best.stock]--;
    filled.push(best);
    const done = new Set(best.fill.placed.map((p) => p.item));
    rest = rest.filter((i) => !done.has(i));
  }
  // se i pezzi di un foglio stanno tutti in un materiale più piccolo ancora disponibile, usa quello
  for (const sheet of filled) {
    const items = sheet.fill.placed.map((p) => p.item);
    for (let s = 0; s < job.stock.length; s++) {
      if (left[s] < 1 || sheetArea(job.stock[s]) >= sheetArea(job.stock[sheet.stock])) continue;
      const f = fill(job.stock[s], items, split, job.kerf);
      if (f.placed.length !== items.length) continue;
      left[s]--;
      left[sheet.stock]++;
      sheet.stock = s;
      sheet.fill = f;
    }
  }
  const sheets = filled.map((s) => toSheet(s.stock, s.fill, job.kerf));
  return {
    sheets,
    rest,
    stockArea: sheets.reduce((n, s) => n + sheetArea(job.stock[s.stock]), 0),
    offcut: Math.max(0, ...sheets.flatMap((s) => s.offcuts.map((r) => r.w * r.h))),
  };
}

const area = (items: readonly Item[]): number => items.reduce((n, i) => n + i.w * i.h, 0);

/** Negativo se `a` è meglio di `b`: meno pezzi fuori, meno materiale, meno fogli, ritaglio più grande. */
function compare(a: Attempt, b: Attempt): number {
  return a.rest.length - b.rest.length || area(a.rest) - area(b.rest) || a.stockArea - b.stockArea || a.sheets.length - b.sheets.length || b.offcut - a.offcut;
}

const fits = (s: StockLine, i: Item): boolean => (i.w <= s.w && i.h <= s.h) || (i.rotate && i.h <= s.w && i.w <= s.h);

export function optimize(job: Job): Plan {
  const items: Item[] = job.pieces.flatMap((p, piece) => Array.from({ length: p.qty }, () => ({ piece, w: p.w, h: p.h, rotate: p.rotate })));
  const possible = items.filter((i) => job.stock.some((s) => fits(s, i)));
  const orders: ((a: Item, b: Item) => number)[] = [
    (a, b) => b.w * b.h - a.w * a.h,
    (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || Math.min(b.w, b.h) - Math.min(a.w, a.h),
  ];
  if (job.mode === 'sheet') orders.push((a, b) => b.w - a.w || b.h - a.h, (a, b) => b.h - a.h || b.w - a.w);
  const splits: Split[] = job.mode === 'sheet' ? ['big', 'h', 'v'] : ['h'];
  const ratios = job.stock.length > 1 ? [true, false] : [true];
  let best: Attempt | null = null;
  for (const by of job.mode === 'sheet' ? orders : orders.slice(0, 1)) {
    const order = [...possible].sort((a, b) => by(a, b) || a.piece - b.piece);
    for (const split of splits) {
      for (const ratio of ratios) {
        const a = attempt(job, order, split, ratio);
        if (!best || compare(a, best) < 0) best = a;
      }
    }
  }
  const unplaced: Unplaced[] = [];
  const add = (i: Item, reason: Unplaced['reason']) => {
    const u = unplaced.find((x) => x.piece === i.piece && x.reason === reason);
    if (u) u.count++;
    else unplaced.push({ piece: i.piece, count: 1, reason });
  };
  const fitting = new Set(possible);
  for (const i of items) if (!fitting.has(i)) add(i, 'size');
  for (const i of best!.rest) add(i, 'stock');
  const sheets = best!.sheets;
  return {
    sheets,
    unplaced,
    usedArea: sheets.reduce((n, s) => n + s.placements.reduce((m, p) => m + p.w * p.h, 0), 0),
    stockArea: best!.stockArea,
  };
}

export interface SheetGroup {
  sheet: Sheet;
  count: number;
}

/** Fogli con la stessa disposizione raccolti insieme. */
export function groupSheets(sheets: readonly Sheet[]): SheetGroup[] {
  const map = new Map<string, SheetGroup>();
  for (const sheet of sheets) {
    const key = `${sheet.stock}:${sheet.placements.map((p) => `${p.piece},${p.x},${p.y},${p.w}`).join(';')}`;
    const g = map.get(key);
    if (g) g.count++;
    else map.set(key, { sheet, count: 1 });
  }
  return [...map.values()];
}

/** Cella CSV: virgolette quando servono; un testo che un foglio di calcolo leggerebbe come formula è neutralizzato. */
export function csvCell(value: string, separator: string): string {
  const safe = /^[=+\-@\t]/.test(value) ? `'${value}` : value;
  return safe.includes(separator) || /["\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export interface CsvOptions {
  separator: ',' | ';';
  header: string[];
  size: (centi: number) => string;
  yes: string;
  no: string;
}

/** Una riga per pezzo tagliato: foglio, materiale, numero e nome del pezzo, misure, posizione, ruotato. */
export function toCsv(job: Job, plan: Plan, o: CsvOptions): string {
  const bar = job.mode === 'bar';
  const rows: string[][] = [o.header];
  plan.sheets.forEach((s, n) => {
    const stock = job.stock[s.stock];
    for (const p of s.placements) {
      const material = bar ? o.size(stock.w) : `${o.size(stock.w)} x ${o.size(stock.h)}`;
      const head = [String(n + 1), material, String(p.piece + 1), job.pieces[p.piece].label];
      rows.push(bar ? [...head, o.size(p.w), o.size(p.x)] : [...head, o.size(p.w), o.size(p.h), o.size(p.x), o.size(p.y), p.rotated ? o.yes : o.no]);
    }
  });
  return rows.map((r) => r.map((c) => csvCell(c, o.separator)).join(o.separator)).join('\r\n') + '\r\n';
}
