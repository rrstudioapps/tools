// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura dei grafici: lettura della tabella, scale e tacche, disegno dell'SVG.
import { detectConvention, parseNumber, type Convention } from '../pivot-table/pivot-table';

export const TYPES = ['bar', 'stacked', 'line', 'area', 'pie', 'donut'] as const;
export type ChartType = (typeof TYPES)[number];
/** Tavolozza di Okabe e Ito, distinguibile anche con le principali forme di daltonismo. */
export const PALETTE = ['#0072b2', '#e69f00', '#009e73', '#cc79a7', '#56b4e9', '#d55e00', '#f0e442', '#555555', '#882255', '#117733', '#ddcc77', '#999933'];
export const MAX_TEXT = 20_000;
export const MAX_CATEGORIES = 60;
export const MAX_SERIES = 8;
export const MAX_SLICES = 12;
export const CHART_W = 800;
export const CHART_H = 500;
const MAX_VALUE = 1e12;
const DASHES = ['', '8 4', '2 4', '12 4 2 4', '4 2', '16 6', '2 2', '8 4 2 4 2 4'];

export interface Series {
  name: string;
  values: (number | null)[];
}
export interface ChartData {
  categories: string[];
  series: Series[];
}

export type ChartErrorCode = 'empty' | 'number' | 'categories' | 'series' | 'negative' | 'zero' | 'slices';
export class ChartError extends Error {
  constructor(
    readonly code: ChartErrorCode,
    readonly detail = '',
  ) {
    super(code);
  }
}

export const isHexColor = (v: string): boolean => /^#[0-9a-f]{6}$/i.test(v);

/**
 * Tabella → dati: prima colonna le categorie, le altre le serie. La prima riga è l'intestazione se contiene
 * del testo nelle colonne dei valori. Con una sola colonna, le categorie sono 1, 2, 3…
 */
export function readData(matrix: readonly (readonly string[])[], fallback: Convention, seriesName: (n: number) => string): ChartData {
  const rows = matrix.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
  const width = rows.reduce((w, r) => Math.max(w, r.length), 0);
  if (!width) throw new ChartError('empty');
  const first = width === 1 ? 0 : 1;
  if (width - first > MAX_SERIES) throw new ChartError('series');
  const convention = detectConvention(rows.flatMap((r) => r.slice(first)), fallback);
  const head = rows[0].slice(first);
  // anche «Regione;2024;2025» è un'intestazione: un'etichetta seguita da anni crescenti
  const years =
    rows.length > 1 && head.length > 1 && parseNumber(rows[0][0], convention) === null && head.every((c, i) => /^(19|20)\d\d$/.test(c) && (!i || +c > +head[i - 1]));
  const hasHeader = years || head.some((c) => c !== '' && parseNumber(c, convention) === null);
  const body = hasHeader ? rows.slice(1) : rows;
  if (!body.length) throw new ChartError('empty');
  if (body.length > MAX_CATEGORIES) throw new ChartError('categories');
  const series = Array.from({ length: width - first }, (_, i) => ({
    name: (hasHeader && rows[0][first + i]) || seriesName(i + 1),
    values: body.map((r) => {
      const cell = r[first + i] ?? '';
      if (cell === '') return null;
      const n = parseNumber(cell, convention);
      if (n === null || Math.abs(n) > MAX_VALUE) throw new ChartError('number', cell.slice(0, 30));
      return n;
    }),
  }));
  if (series.every((s) => s.values.every((v) => v === null))) throw new ChartError('empty');
  return { categories: body.map((r, i) => (first ? (r[0] ?? '') : String(i + 1))), series };
}

/** Passo «bello» (1, 2, 2,5, 5 × 10^n) non inferiore a quello richiesto. */
export function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}

/** Tacche che coprono l'intervallo [min, max]; un intervallo nullo si allarga fino allo zero. */
export function niceTicks(min: number, max: number, target = 5): number[] {
  if (min === max) {
    if (min > 0) min = 0;
    else if (min < 0) max = 0;
    else max = 1;
  }
  const step = niceStep((max - min) / target);
  const lo = Math.floor(min / step + 1e-9);
  const hi = Math.ceil(max / step - 1e-9);
  return Array.from({ length: hi - lo + 1 }, (_, i) => Number(((lo + i) * step).toPrecision(12)));
}

/** Testo sicuro dentro l'SVG: senza caratteri vietati in XML e con le entità. */
export function escapeXml(s: string): string {
  return [...s]
    .filter((c) => {
      const p = c.codePointAt(0)!;
      return p === 9 || p === 10 || (p >= 32 && !(p >= 0xd800 && p <= 0xdfff) && p !== 0xfffe && p !== 0xffff);
    })
    .join('')
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function truncate(s: string, max: number): string {
  const chars = [...s];
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s;
}

/** Nero o bianco, quello che si legge meglio sul colore dato (luminanza relativa WCAG). */
export function textColorOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
}

export interface ChartOptions {
  type: ChartType;
  title: string;
  yLabel: string;
  values: boolean;
  legend: boolean;
  /** Solo per le linee: barre e aree partono sempre da zero. */
  fromZero: boolean;
  colors: readonly string[];
  /** Serie disegnata a torta o ciambella. */
  pieSeries: number;
  format: (n: number) => string;
}

const r2 = (n: number) => String(Math.round(n * 100) / 100);
/** Larghezza approssimata di un testo in sans-serif. */
const textWidth = (s: string, size: number) => [...s].length * size * 0.58;
const colorOf = (o: ChartOptions, i: number) => {
  const c = o.colors[i % PALETTE.length];
  return c && isHexColor(c) ? c : PALETTE[i % PALETTE.length];
};
const text = (x: number, y: number, s: string, attrs = '') => `<text x="${r2(x)}" y="${r2(y)}"${attrs ? ' ' + attrs : ''}>${escapeXml(s)}</text>`;

/** Voci di legenda su più righe, centrate. Restituisce il markup e l'altezza occupata. */
function legend(items: { label: string; color: string; dash?: string }[], top: number, line: boolean): { svg: string; height: number } {
  const rows: { item: (typeof items)[number]; width: number }[][] = [[]];
  let used = 0;
  for (const item of items) {
    const width = 36 + textWidth(item.label, 13) + 12;
    if (used + width > CHART_W - 20 && rows[rows.length - 1].length) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push({ item, width });
    used += width;
  }
  let svg = '';
  rows.forEach((row, i) => {
    let x = (CHART_W - row.reduce((s, e) => s + e.width, 0)) / 2;
    const y = top + i * 20;
    for (const { item, width } of row) {
      svg += line
        ? `<line x1="${r2(x)}" y1="${y}" x2="${r2(x + 28)}" y2="${y}" stroke="${item.color}" stroke-width="3" stroke-dasharray="${item.dash ?? ''}"/>`
        : `<rect x="${r2(x + 14)}" y="${y - 6}" width="12" height="12" fill="${item.color}"/>`;
      svg += text(x + 34, y + 4.5, item.label);
      x += width;
    }
  });
  return { svg, height: rows.length * 20 };
}

export const isPie = (t: ChartType): boolean => t === 'pie' || t === 'donut';

/** Fette della torta: solo valori positivi, con la loro quota. */
export function slices(data: ChartData, series: number): { label: string; value: number; share: number }[] {
  const s = data.series[series] ?? data.series[0];
  const list = data.categories.map((label, i) => ({ label, value: s.values[i] ?? 0 }));
  if (list.some((x) => x.value < 0)) throw new ChartError('negative');
  const positive = list.filter((x) => x.value > 0);
  const total = positive.reduce((sum, x) => sum + x.value, 0);
  if (!total) throw new ChartError('zero');
  if (positive.length > MAX_SLICES) throw new ChartError('slices');
  return positive.map((x) => ({ ...x, share: x.value / total }));
}

function drawPie(data: ChartData, o: ChartOptions, top: number): string {
  const list = slices(data, o.pieSeries);
  const cx = o.legend ? 270 : CHART_W / 2;
  const cy = (top + CHART_H) / 2;
  const radius = Math.min(200, (CHART_H - top) / 2 - 12);
  const inner = o.type === 'donut' ? radius * 0.55 : 0;
  const at = (turn: number, r: number) => `${r2(cx + r * Math.sin(turn * 2 * Math.PI))} ${r2(cy - r * Math.cos(turn * 2 * Math.PI))}`;
  let start = 0;
  let svg = '';
  let labels = '';
  list.forEach((s, i) => {
    const end = start + s.share;
    const color = colorOf(o, i);
    let d: string;
    if (list.length === 1) {
      // un arco di 360° non si disegna: due mezzi cerchi
      const ring = (r: number, sweep: number) => `M${at(0, r)}A${r2(r)} ${r2(r)} 0 1 ${sweep} ${at(0.5, r)}A${r2(r)} ${r2(r)} 0 1 ${sweep} ${at(0, r)}Z`;
      d = ring(radius, 1) + (inner ? ring(inner, 0) : '');
    } else {
      const large = s.share > 0.5 ? 1 : 0;
      d = `M${at(start, radius)}A${r2(radius)} ${r2(radius)} 0 ${large} 1 ${at(end, radius)}`;
      d += inner ? `L${at(end, inner)}A${r2(inner)} ${r2(inner)} 0 ${large} 0 ${at(start, inner)}Z` : `L${r2(cx)} ${r2(cy)}Z`;
    }
    svg += `<path d="${d}" fill="${color}" stroke="#ffffff" stroke-width="2"/>`;
    if (o.values && s.share >= 0.05) {
      const [x, y] = at(start + s.share / 2, inner ? (radius + inner) / 2 : radius * 0.66).split(' ').map(Number);
      labels += text(x, y + 4.5, o.format(Math.round(s.share * 1000) / 10) + '%', `text-anchor="middle" fill="${textColorOn(color)}"`);
    }
    start = end;
  });
  if (o.legend) {
    const y0 = cy - (list.length * 24) / 2 + 12;
    list.forEach((s, i) => {
      const y = y0 + i * 24;
      const color = colorOf(o, i);
      svg += `<rect x="500" y="${r2(y - 6)}" width="12" height="12" fill="${color}"/>`;
      svg += text(520, y + 4.5, `${truncate(s.label, 22)}: ${truncate(o.format(s.value), 16)}`);
    });
  }
  return svg + labels;
}

function drawAxes(data: ChartData, o: ChartOptions, top: number): string {
  const { categories, series } = data;
  const stacked = o.type === 'stacked';
  const bars = o.type === 'bar' || stacked;
  // estremi dei valori (nelle barre impilate: somma dei positivi e somma dei negativi)
  const numbers = stacked
    ? categories.flatMap((_, i) => [1, -1].map((sign) => series.reduce((sum, s) => sum + (Math.sign(s.values[i] ?? 0) === sign ? s.values[i]! : 0), 0)))
    : series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (o.type !== 'line' || o.fromZero) numbers.push(0);
  const ticks = niceTicks(Math.min(...numbers), Math.max(...numbers));
  const min = ticks[0];
  const max = ticks[ticks.length - 1];
  const tickLabels = ticks.map((t) => o.format(t));

  const names = categories.map((c) => truncate(c, 18));
  const longest = Math.max(...names.map((n) => textWidth(n, 12)));
  const left = Math.max(...tickLabels.map((t) => textWidth(t, 12))) + 14 + (o.yLabel ? 22 : 0);
  const right = CHART_W - 16;
  const rotate = longest + 6 > (right - Math.max(left, 40)) / categories.length;
  const x0 = Math.max(left, rotate ? Math.min(120, textWidth(names[0], 12) * 0.77) : 40);
  const bottom = CHART_H - (rotate ? longest * 0.65 + 28 : 30);
  const y = (v: number) => bottom - ((v - min) / (max - min)) * (bottom - top);
  const slot = (right - x0) / categories.length;
  const center = (i: number) => x0 + slot * (i + 0.5);

  let svg = '';
  ticks.forEach((t, i) => {
    svg += `<line x1="${r2(x0)}" y1="${r2(y(t))}" x2="${right}" y2="${r2(y(t))}" stroke="${t === 0 ? '#555555' : '#dddddd'}"/>`;
    svg += text(x0 - 8, y(t) + 4, tickLabels[i], 'text-anchor="end" font-size="12"');
  });
  // con molte categorie se ne scrive una ogni tante, per non sovrapporre i nomi
  const every = Math.max(1, Math.ceil(16 / slot));
  names.forEach((n, i) => {
    if (i % every) return;
    const cx = center(i);
    svg += rotate
      ? text(cx, bottom + 14, n, `text-anchor="end" font-size="12" transform="rotate(-40 ${r2(cx)} ${r2(bottom + 14)})"`)
      : text(cx, bottom + 18, n, 'text-anchor="middle" font-size="12"');
  });
  if (o.yLabel) {
    const my = (top + bottom) / 2;
    svg += text(16, my, truncate(o.yLabel, 50), `text-anchor="middle" transform="rotate(-90 16 ${r2(my)})"`);
  }

  let labels = '';
  const label = (cx: number, cy: number, v: number, fill = '#111111') => {
    if (o.values) labels += text(cx, cy, o.format(v), `text-anchor="middle" font-size="11" fill="${fill}"`);
  };
  if (bars) {
    const width = (slot * 0.8) / (stacked ? 1 : series.length);
    const up = categories.map(() => 0);
    const down = categories.map(() => 0);
    series.forEach((s, si) => {
      const color = colorOf(o, si);
      s.values.forEach((v, i) => {
        if (v === null) return;
        const base = stacked ? (v < 0 ? down[i] : up[i]) : 0;
        if (stacked) (v < 0 ? down : up)[i] = base + v;
        const x = center(i) - slot * 0.4 + (stacked ? 0 : si * width);
        const y1 = y(base + v);
        const y2 = y(base);
        const height = Math.abs(y2 - y1);
        svg += `<rect x="${r2(x)}" y="${r2(Math.min(y1, y2))}" width="${r2(width)}" height="${r2(height)}" fill="${color}"${stacked ? ' stroke="#ffffff"' : ''}/>`;
        if (stacked) {
          if (height >= 14) label(x + width / 2, (y1 + y2) / 2 + 4, v, textColorOn(color));
        } else label(x + width / 2, v < 0 ? y1 + 13 : y1 - 4, v);
      });
    });
  } else {
    series.forEach((s, si) => {
      const color = colorOf(o, si);
      // i valori mancanti spezzano la linea
      const runs: [number, number][][] = [[]];
      s.values.forEach((v, i) => {
        if (v === null) runs.push([]);
        else runs[runs.length - 1].push([center(i), y(v)]);
      });
      for (const run of runs) {
        if (!run.length) continue;
        const d = run.map(([px, py], k) => `${k ? 'L' : 'M'}${r2(px)} ${r2(py)}`).join('');
        if (o.type === 'area') svg += `<path d="${d}L${r2(run[run.length - 1][0])} ${r2(y(0))}L${r2(run[0][0])} ${r2(y(0))}Z" fill="${color}" fill-opacity="0.25"/>`;
        svg += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-dasharray="${DASHES[si]}"/>`;
        for (const [px, py] of run) svg += `<circle cx="${r2(px)}" cy="${r2(py)}" r="3.5" fill="${color}"/>`;
      }
      s.values.forEach((v, i) => v !== null && label(center(i), y(v) - 8, v));
    });
  }
  return svg + labels;
}

/** SVG completo (fondo bianco) del grafico. */
export function chartSvg(data: ChartData, o: ChartOptions): string {
  let body = '';
  let top = 16;
  if (o.title) {
    body += text(CHART_W / 2, 28, truncate(o.title, 70), 'text-anchor="middle" font-size="18" font-weight="bold"');
    top = 48;
  }
  if (o.legend && !isPie(o.type)) {
    const key = legend(
      data.series.map((s, i) => ({ label: truncate(s.name, 30), color: colorOf(o, i), dash: DASHES[i] })),
      top + 4,
      o.type === 'line' || o.type === 'area',
    );
    body += key.svg;
    top += key.height + 4;
  }
  body += isPie(o.type) ? drawPie(data, o, top) : drawAxes(data, o, top + 12);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_W}" height="${CHART_H}" viewBox="0 0 ${CHART_W} ${CHART_H}" font-family="sans-serif" font-size="13" fill="#111111">` +
    `<rect width="${CHART_W}" height="${CHART_H}" fill="#ffffff"/>${body}</svg>`
  );
}
