// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Grafico di funzioni di x: compilazione (col parser della calcolatrice scientifica), campionamento con taglio delle
 * discontinuità, zeri, intersezioni, tabella e disegno.
 */
import { prepare, type AngleMode, type CalcError } from '../scientific-calculator/scientific-calculator';

export const MAX_FUNCTIONS = 4;
/** La x diventa `(ans)`: 60 caratteri restano sempre sotto il limite del parser. */
export const MAX_EXPR = 60;
export const MAX_ROWS = 200;
export const MAX_POINTS = 50;
export const MAX_BOUND = 1e9;
export const MIN_SPAN = 1e-6;
export const PLOT_W = 600;
export const PLOT_H = 400;

const CURVE_STEPS = 800;
const ROOT_STEPS = 1000;

export type Fn = (x: number) => number;
export type Compiled = { ok: true; f: Fn } | { ok: false; error: CalcError; detail?: string };

export interface View {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

export interface Pt {
  x: number;
  y: number;
}

/** Prepara l'espressione: `f(x)` vale NaN dove la funzione non è definita. Gli errori di scrittura sono nel risultato. */
export function compile(expr: string, angle: AngleMode): Compiled {
  const body = expr.replace(/^\s*(?:y|f\s*\(\s*x\s*\))\s*=/i, '');
  if (body.trim() === '') return { ok: false, error: 'empty' };
  if (body.length > MAX_EXPR) return { ok: false, error: 'tooLong' };
  if (/(?<![a-z])ans(?![a-z])/i.test(body)) return { ok: false, error: 'unknown', detail: 'ans' };
  const source = body.replace(/(?<![a-z])x(?![a-z0-9])/gi, '(ans)');
  const run = prepare(source, angle);
  // gli errori di scrittura non dipendono da x, ma un errore di dominio può nasconderli: si prova più di un valore
  for (const probe of [0.5, 2, -3, -0.5, 100]) {
    const r = run(probe);
    if (!r.ok && (r.error === 'syntax' || r.error === 'parens' || r.error === 'unknown' || r.error === 'tooLong')) {
      return { ok: false, error: r.error, detail: r.detail };
    }
  }
  return {
    ok: true,
    f: (x) => {
      const r = run(x);
      return r.ok ? r.value : NaN;
    },
  };
}

/** Vero se fra due punti c'è un salto o un polo: dimezzando l'intervallo la differenza non si riduce. */
function isJump(f: Fn, x0: number, y0: number, x1: number, y1: number): boolean {
  const start = Math.abs(y1 - y0);
  for (let i = 0; i < 24; i++) {
    const m = (x0 + x1) / 2;
    const ym = f(m);
    if (!Number.isFinite(ym)) return true;
    if (Math.abs(ym - y0) >= Math.abs(y1 - ym)) {
      x1 = m;
      y1 = ym;
    } else {
      x0 = m;
      y0 = ym;
    }
  }
  return Math.abs(y1 - y0) > start / 2;
}

/** Ultimo punto definito andando da `inside` (definito) verso `outside` (non definito). */
function edge(f: Fn, inside: number, outside: number): Pt {
  let y = f(inside);
  for (let i = 0; i < 50; i++) {
    const m = (inside + outside) / 2;
    const ym = f(m);
    if (Number.isFinite(ym)) {
      inside = m;
      y = ym;
    } else outside = m;
  }
  return { x: inside, y };
}

/** Curva come spezzate separate: nessun segmento attraversa un salto, un asintoto o un tratto non definito. */
export function sample(f: Fn, view: View): Pt[][] {
  const out: Pt[][] = [];
  let line: Pt[] = [];
  const flush = () => {
    if (line.length > 1) out.push(line);
    line = [];
  };
  const small = (view.ymax - view.ymin) / PLOT_H;
  let px = view.xmin;
  let py = f(px);
  if (Number.isFinite(py)) line.push({ x: px, y: py });
  for (let i = 1; i <= CURVE_STEPS; i++) {
    const x = view.xmin + ((view.xmax - view.xmin) * i) / CURVE_STEPS;
    const y = f(x);
    const was = Number.isFinite(py);
    const is = Number.isFinite(y);
    if (was && is) {
      if (Math.abs(y - py) > small && isJump(f, px, py, x, y)) flush();
      line.push({ x, y });
    } else if (was) {
      line.push(edge(f, px, x));
      flush();
    } else if (is) {
      line.push(edge(f, x, px), { x, y });
    }
    px = x;
    py = y;
  }
  flush();
  return out;
}

export interface Roots {
  xs: number[];
  /** La funzione è nulla su un intero tratto (per esempio due curve coincidenti). */
  flat: boolean;
  /** Ce ne sono più di `MAX_POINTS`. */
  more: boolean;
}

function bisect(f: Fn, a: number, ya: number, b: number): number {
  for (let i = 0; i < 80; i++) {
    const m = (a + b) / 2;
    if (m === a || m === b) break;
    const ym = f(m);
    if (ym === 0 || !Number.isFinite(ym)) return m;
    if (ym < 0 === ya < 0) {
      a = m;
      ya = ym;
    } else b = m;
  }
  return (a + b) / 2;
}

/** Minimo di |f| in [a, b] con la sezione aurea: serve agli zeri dove la curva tocca l'asse senza attraversarlo. */
function minAbs(f: Fn, a: number, b: number): Pt {
  const k = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 70; i++) {
    const c = b - k * (b - a);
    const d = a + k * (b - a);
    if (Math.abs(f(c)) < Math.abs(f(d))) b = d;
    else a = c;
  }
  const x = (a + b) / 2;
  return { x, y: Math.abs(f(x)) };
}

export function findRoots(f: Fn, xmin: number, xmax: number): Roots {
  const span = xmax - xmin;
  const xs = Array.from({ length: ROOT_STEPS + 1 }, (_, i) => xmin + (span * i) / ROOT_STEPS);
  const ys = xs.map(f);
  const found: number[] = [];
  let flat = false;
  // superato il tetto (con margine per i doppioni) è inutile continuare: gli zeri arrivano in ordine di x
  for (let i = 0; i <= ROOT_STEPS && found.length <= 2 * MAX_POINTS; i++) {
    const [x, y, prev, next] = [xs[i], ys[i], ys[i - 1], ys[i + 1]];
    if (y === 0) {
      if (prev === 0 || next === 0) flat = true;
      else found.push(x);
      continue;
    }
    if (!Number.isFinite(y)) continue;
    if (i > 0 && Number.isFinite(prev) && prev !== 0 && prev < 0 !== y < 0) {
      if (!isJump(f, xs[i - 1], prev, x, y)) found.push(bisect(f, xs[i - 1], prev, x));
    }
    // bordo del dominio (per esempio sqrt(x - 0,3))
    for (const j of [i - 1, i + 1]) {
      if (j >= 0 && j <= ROOT_STEPS && !Number.isFinite(ys[j])) {
        const p = edge(f, x, xs[j]);
        if (Math.abs(p.y) < 1e-6) found.push(p.x);
      }
    }
    const sameSide = (v: number) => Number.isFinite(v) && v !== 0 && v < 0 === y < 0 && Math.abs(y) <= Math.abs(v);
    // vicino a un punto di tangenza il valore centrale è molto più piccolo di almeno uno dei due accanto
    if (sameSide(prev) && sameSide(next) && Math.abs(y) <= Math.max(Math.abs(prev), Math.abs(next)) / 2) {
      const m = minAbs(f, xs[i - 1], xs[i + 1]);
      if (m.y < 1e-9) found.push(m.x);
    }
  }
  const unique: number[] = [];
  for (const x of found.sort((a, b) => a - b)) {
    const v = Math.abs(x) < span * 1e-9 ? 0 : x;
    if (!unique.length || v - unique[unique.length - 1] > span * 1e-6) unique.push(v);
  }
  return { xs: unique.slice(0, MAX_POINTS), flat, more: unique.length > MAX_POINTS };
}

/** Intersezioni di due funzioni: gli zeri della differenza, con il rumore di arrotondamento azzerato. */
export function findIntersections(f: Fn, g: Fn, xmin: number, xmax: number): { points: Pt[]; flat: boolean; more: boolean } {
  const diff: Fn = (x) => {
    const a = f(x);
    const b = g(x);
    const d = a - b;
    return Math.abs(d) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b)) ? 0 : d;
  };
  const r = findRoots(diff, xmin, xmax);
  const points = r.xs.map((x) => ({ x, y: f(x) })).filter((p) => Number.isFinite(p.y));
  return { points, flat: r.flat, more: r.more };
}

export function validView(v: View): boolean {
  const ok = (a: number, b: number) => Math.abs(a) <= MAX_BOUND && Math.abs(b) <= MAX_BOUND && b - a >= MIN_SPAN;
  return ok(v.xmin, v.xmax) && ok(v.ymin, v.ymax);
}

const round = (n: number) => Number(n.toPrecision(10));

/** Ingrandisce (factor < 1) o rimpicciolisce attorno al centro; `dx` e `dy` spostano di una frazione dell'ampiezza. */
export function moveView(v: View, factor: number, dx = 0, dy = 0): View {
  const axis = (a: number, b: number, shift: number): [number, number] => {
    const half = ((b - a) / 2) * factor;
    const mid = (a + b) / 2 + (b - a) * shift;
    return [round(mid - half), round(mid + half)];
  };
  const [xmin, xmax] = axis(v.xmin, v.xmax, dx);
  const [ymin, ymax] = axis(v.ymin, v.ymax, dy);
  const next = { xmin, xmax, ymin, ymax };
  return validView(next) ? next : v;
}

/** Intervallo verticale adatto alle funzioni nell'intervallo di x (esclude i valori estremi vicino agli asintoti). */
export function fitY(fns: Fn[], v: View): View {
  const ys: number[] = [];
  for (const f of fns) {
    for (let i = 0; i <= 400; i++) {
      const y = f(v.xmin + ((v.xmax - v.xmin) * i) / 400);
      if (Number.isFinite(y)) ys.push(y);
    }
  }
  if (!ys.length) return v;
  ys.sort((a, b) => a - b);
  let lo = ys[Math.floor((ys.length - 1) * 0.02)];
  let hi = ys[Math.ceil((ys.length - 1) * 0.98)];
  if (hi - lo < MIN_SPAN) [lo, hi] = [lo - 1, hi + 1];
  const pad = (hi - lo) * 0.1;
  const next = { ...v, ymin: round(lo - pad), ymax: round(hi + pad) };
  return validView(next) ? next : v;
}

export interface TableRow {
  x: number;
  ys: number[];
}

/** Righe della tabella, o null se l'intervallo non è valido o supera `MAX_ROWS`. */
export function table(fns: Fn[], from: number, to: number, step: number): TableRow[] | null {
  if (!(step > 0) || !(to >= from) || Math.abs(from) > MAX_BOUND || Math.abs(to) > MAX_BOUND) return null;
  const count = Math.floor((to - from) / step + 1e-9) + 1;
  if (count > MAX_ROWS) return null;
  return Array.from({ length: count }, (_, i) => {
    const x = Number((from + i * step).toPrecision(12));
    return { x, ys: fns.map((f) => f(x)) };
  });
}

/** Valori «tondi» (1, 2, 5 × 10ⁿ) per la griglia: circa 5-10 per asse. */
export function ticks(min: number, max: number): number[] {
  const raw = (max - min) / 8;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * base).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let i = Math.ceil(min / step); i * step <= max && out.length < 30; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}

export interface Tick {
  pos: number;
  label: string;
}

export interface Plot {
  xTicks: Tick[];
  yTicks: Tick[];
  /** Posizione degli assi, null se lo zero è fuori dalla vista. */
  axisX: number | null;
  axisY: number | null;
  curves: { index: number; d: string }[];
  roots: Pt[];
  crossings: Pt[];
}

/** Tratteggi delle curve: si distinguono anche senza colori. */
export const DASHES = ['none', '10 6', '2 5', '14 5 2 5'] as const;

export function buildPlot(
  curves: { index: number; lines: Pt[][] }[],
  roots: number[],
  crossings: Pt[],
  view: View,
  label: (n: number) => string,
): Plot {
  const sx = (x: number) => ((x - view.xmin) / (view.xmax - view.xmin)) * PLOT_W;
  const sy = (y: number) => PLOT_H - ((y - view.ymin) / (view.ymax - view.ymin)) * PLOT_H;
  // i valori enormi vicino agli asintoti si fermano poco fuori dal riquadro
  const cy = (y: number) => Math.min(2 * PLOT_H, Math.max(-PLOT_H, sy(y)));
  const inside = (p: Pt) => p.y >= view.ymin && p.y <= view.ymax;
  const screen = (p: Pt): Pt => ({ x: sx(p.x), y: sy(p.y) });
  return {
    // sul bordo resta la riga della griglia ma non il numero, che uscirebbe tagliato
    xTicks: ticks(view.xmin, view.xmax).map((v) => ({ pos: sx(v), label: sx(v) < 16 || sx(v) > PLOT_W - 16 ? '' : label(v) })),
    yTicks: ticks(view.ymin, view.ymax).map((v) => ({ pos: sy(v), label: sy(v) < 16 || sy(v) > PLOT_H - 4 ? '' : label(v) })),
    axisX: view.ymin <= 0 && view.ymax >= 0 ? sy(0) : null,
    axisY: view.xmin <= 0 && view.xmax >= 0 ? sx(0) : null,
    curves: curves.map((c) => ({
      index: c.index,
      d: c.lines.map((l) => 'M' + l.map((p) => `${sx(p.x).toFixed(2)} ${cy(p.y).toFixed(2)}`).join('L')).join(''),
    })),
    roots: roots.map((x) => ({ x, y: 0 })).filter(inside).map(screen),
    crossings: crossings.filter(inside).map(screen),
  };
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** SVG autonomo da scaricare: fondo bianco, griglia, assi, curve e legenda (una riga per funzione). */
export function toSvg(plot: Plot, legend: { index: number; text: string }[]): string {
  const height = PLOT_H + 12 + legend.length * 20;
  const line = (x1: number, y1: number, x2: number, y2: number, color: string) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}"/>`;
  const text = (x: number, y: number, s: string, anchor = 'start') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}">${xml(s)}</text>`;
  const dash = (i: number) => (DASHES[i] === 'none' ? '' : ` stroke-dasharray="${DASHES[i]}"`);
  const labelY = Math.min(PLOT_H - 4, Math.max(12, (plot.axisX ?? PLOT_H) + 14));
  const labelX = Math.min(PLOT_W - 40, Math.max(4, (plot.axisY ?? 0) + 4));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PLOT_W}" height="${height}" viewBox="0 0 ${PLOT_W} ${height}" font-family="sans-serif" font-size="12">`,
    `<rect width="${PLOT_W}" height="${height}" fill="#fff"/>`,
    `<svg width="${PLOT_W}" height="${PLOT_H}" viewBox="0 0 ${PLOT_W} ${PLOT_H}">`,
    ...plot.xTicks.map((t) => line(t.pos, 0, t.pos, PLOT_H, '#ddd') + text(t.pos, labelY, t.label, 'middle')),
    ...plot.yTicks.map((t) => line(0, t.pos, PLOT_W, t.pos, '#ddd') + text(labelX, t.pos - 3, t.label)),
    plot.axisX === null ? '' : line(0, plot.axisX, PLOT_W, plot.axisX, '#555'),
    plot.axisY === null ? '' : line(plot.axisY, 0, plot.axisY, PLOT_H, '#555'),
    ...plot.curves.map((c) => `<path d="${c.d}" fill="none" stroke="#000" stroke-width="2"${dash(c.index)}/>`),
    ...plot.roots.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#000"/>`),
    ...plot.crossings.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#fff" stroke="#000" stroke-width="2"/>`),
    '</svg>',
    ...legend.map((l, i) => {
      const y = PLOT_H + 20 + i * 20;
      return `<line x1="8" y1="${y}" x2="56" y2="${y}" stroke="#000" stroke-width="2"${dash(l.index)}/>` + text(64, y + 4, l.text);
    }),
    '</svg>',
  ].join('');
}
