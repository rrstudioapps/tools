// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Fogli da stampare: geometria pura in millimetri, con l'origine in alto a sinistra.
 * Le rigature italiane A, B e C non sono uno standard: ogni produttore usa misure sue, qui sono fissate e dichiarate.
 */

export const PAPER_TYPES = ['ruled-a', 'ruled-b', 'ruled-c', 'ruled-college', 'ruled-wide', 'grid4', 'grid5', 'grid10', 'dots', 'iso', 'music', 'millimetre', 'cornell'] as const;
export type PaperType = (typeof PAPER_TYPES)[number];

export const FORMATS = ['a4', 'a5', 'a3', 'letter'] as const;
export type Format = (typeof FORMATS)[number];
export const ORIENTATIONS = ['portrait', 'landscape'] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

/** Lati corti e lunghi in mm (ISO 216 e US Letter). */
export const PAPER_SIZES: Record<Format, readonly [number, number]> = { a4: [210, 297], a5: [148, 210], a3: [297, 420], letter: [215.9, 279.4] };

export const COLORS = { grey: '#9a9a9a', blue: '#7fa7d9', green: '#7fb98a', red: '#d98a8a', black: '#000000' } as const;
export type ColorName = keyof typeof COLORS;
export const COLOR_NAMES = Object.keys(COLORS) as ColorName[];

export const LIMITS = { weight: [0.05, 1], margin: [0, 40], spacing: [3, 20], pages: [1, 100] } as const;

/** Fasce di una riga di scrittura (distanze fra le linee, in mm) e spazio fino alla riga successiva. */
export const RULINGS: Record<'ruled-a' | 'ruled-b' | 'ruled-c' | 'ruled-college' | 'ruled-wide', { bands: number[]; gap: number }> = {
  'ruled-a': { bands: [5, 5, 5], gap: 5 },
  'ruled-b': { bands: [3, 3, 3], gap: 4 },
  'ruled-c': { bands: [3], gap: 6 },
  'ruled-college': { bands: [], gap: 7.1 },
  'ruled-wide': { bands: [], gap: 8.7 },
};
const GRIDS = { grid4: 4, grid5: 5, grid10: 10 } as const;
/** Pentagramma: cinque linee a 2 mm (altezza 8 mm), 12 mm fra un pentagramma e il successivo. */
export const STAFF = { spacing: 2, lines: 5, gap: 12 } as const;
/** Cornell: colonna degli spunti, riquadro di sintesi e riga (mm). */
export const CORNELL = { cue: 63.5, summary: 50.8, line: 7 } as const;

export interface PaperOptions {
  type: PaperType;
  format: Format;
  orientation: Orientation;
  color: ColorName;
  /** Spessore di base delle linee in mm. */
  weight: number;
  margin: number;
  /** Passo per puntinato e isometrico, in mm. */
  spacing: number;
  pages: number;
}

export const DEFAULT_PAPER: PaperOptions = { type: 'grid5', format: 'a4', orientation: 'portrait', color: 'grey', weight: 0.2, margin: 10, spacing: 5, pages: 1 };

export type Segment = [x1: number, y1: number, x2: number, y2: number];
/** Segmenti che hanno lo stesso spessore (mm). Un punto è un segmento di lunghezza zero con estremità tonde. */
export interface Layer {
  width: number;
  segments: Segment[];
}
export interface Sheet {
  width: number;
  height: number;
  layers: Layer[];
}

export function pageSize(format: Format, orientation: Orientation): [number, number] {
  const [s, l] = PAPER_SIZES[format];
  return orientation === 'portrait' ? [s, l] : [l, s];
}

export type PaperError = 'weight' | 'margin' | 'spacing' | 'pages' | 'empty';

export function validate(o: PaperOptions): PaperError[] {
  const out: PaperError[] = [];
  const bad = (v: number, [min, max]: readonly [number, number]) => !Number.isFinite(v) || v < min || v > max;
  if (bad(o.weight, LIMITS.weight)) out.push('weight');
  if (bad(o.margin, LIMITS.margin)) out.push('margin');
  if ((o.type === 'dots' || o.type === 'iso') && bad(o.spacing, LIMITS.spacing)) out.push('spacing');
  if (bad(o.pages, LIMITS.pages) || !Number.isInteger(o.pages)) out.push('pages');
  return out;
}

/** Arrotonda a un milionesimo di mm: via il rumore della virgola mobile. */
const r = (v: number): number => Math.round(v * 1e6) / 1e6;
/** Quanti passi interi stanno nella lunghezza (con tolleranza per gli errori di arrotondamento). */
const steps = (length: number, step: number): number => Math.max(0, Math.floor(length / step + 1e-9));

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Riquadro di `nx × ny` passi interi, centrato nell'area utile. */
function centred(area: Box, nx: number, sx: number, ny: number, sy: number): Box {
  const w = nx * sx;
  const h = ny * sy;
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

const horizontal = (b: Box, y: number): Segment => [r(b.x), r(y), r(b.x + b.w), r(y)];
const vertical = (b: Box, x: number): Segment => [r(x), r(b.y), r(x), r(b.y + b.h)];

function gridSegments(area: Box, step: number): Segment[] {
  const nx = steps(area.w, step);
  const ny = steps(area.h, step);
  if (!nx || !ny) return [];
  const b = centred(area, nx, step, ny, step);
  const out: Segment[] = [];
  for (let i = 0; i <= nx; i++) out.push(vertical(b, b.x + i * step));
  for (let j = 0; j <= ny; j++) out.push(horizontal(b, b.y + j * step));
  return out;
}

/** Righe di scrittura: gruppi di linee (una per le righe semplici) ripetuti e centrati in altezza. */
function ruledSegments(area: Box, bands: number[], gap: number): Segment[] {
  const block = bands.reduce((a, b) => a + b, 0);
  // righe semplici: si scrive sopra la linea, quindi serve un passo libero anche sopra la prima
  const top = bands.length ? 0 : gap;
  const period = block + gap;
  if (area.h + 1e-9 < top + block || area.w <= 0) return [];
  const count = Math.floor((area.h - top - block) / period + 1e-9) + 1;
  const used = top + (count - 1) * period + block;
  let y = area.y + (area.h - used) / 2 + top;
  const out: Segment[] = [];
  for (let i = 0; i < count; i++) {
    let at = y;
    out.push(horizontal(area, at));
    for (const band of bands) out.push(horizontal(area, (at += band)));
    y += period;
  }
  return out;
}

/** Parte di un segmento dentro il riquadro (Liang-Barsky), o null. */
export function clipSegment([x1, y1, x2, y2]: Segment, b: Box): Segment | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, x1 - b.x],
    [dx, b.x + b.w - x1],
    [-dy, y1 - b.y],
    [dy, b.y + b.h - y1],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < -1e-9) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  if (t1 - t0 <= 1e-9) return null;
  return [r(x1 + t0 * dx), r(y1 + t0 * dy), r(x1 + t1 * dx), r(y1 + t1 * dy)];
}

/** Reticolo di triangoli equilateri di lato `side`: verticali e due famiglie di linee a ±30°. */
function isoSegments(area: Box, side: number): Segment[] {
  const column = (side * Math.sqrt(3)) / 2;
  const nx = steps(area.w, column);
  const ny = steps(area.h, side);
  if (!nx || !ny) return [];
  const b = centred(area, nx, column, ny, side);
  const out: Segment[] = [];
  for (let i = 0; i <= nx; i++) out.push(vertical(b, b.x + i * column));
  const slope = 1 / Math.sqrt(3);
  const rise = b.w * slope;
  for (const sign of [1, -1]) {
    // ogni linea: y = y0 + sign·(x − b.x)·tan 30°, con y0 multiplo del lato
    const first = sign > 0 ? -Math.ceil(rise / side) : 0;
    const last = sign > 0 ? ny : ny + Math.ceil(rise / side);
    for (let k = first; k <= last; k++) {
      const y0 = b.y + k * side;
      const s = clipSegment([b.x, y0, b.x + b.w, y0 + sign * rise], b);
      if (s) out.push(s);
    }
  }
  return out;
}

function dotSegments(area: Box, step: number): Segment[] {
  if (area.w < 0 || area.h < 0) return [];
  const nx = steps(area.w, step);
  const ny = steps(area.h, step);
  const b = centred(area, nx, step, ny, step);
  const out: Segment[] = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = r(b.x + i * step);
      const y = r(b.y + j * step);
      out.push([x, y, x, y]);
    }
  }
  return out;
}

function millimetreLayers(area: Box, weight: number): Layer[] {
  // lati multipli di 10 mm, così i quadrati grandi sono tutti interi
  const nx = steps(area.w, 10) * 10;
  const ny = steps(area.h, 10) * 10;
  if (!nx || !ny) return [];
  const b = centred(area, nx, 1, ny, 1);
  const minor: Segment[] = [];
  const mid: Segment[] = [];
  const major: Segment[] = [];
  const pick = (i: number) => (i % 10 === 0 ? major : i % 5 === 0 ? mid : minor);
  for (let i = 0; i <= nx; i++) pick(i).push(vertical(b, b.x + i));
  for (let j = 0; j <= ny; j++) pick(j).push(horizontal(b, b.y + j));
  return [
    { width: r(weight / 2), segments: minor },
    { width: weight, segments: mid },
    { width: r(weight * 2), segments: major },
  ];
}

function musicSegments(area: Box): Segment[] {
  const height = STAFF.spacing * (STAFF.lines - 1);
  if (area.h + 1e-9 < height || area.w <= 0) return [];
  const count = Math.floor((area.h - height) / (height + STAFF.gap) + 1e-9) + 1;
  const used = count * height + (count - 1) * STAFF.gap;
  const top = area.y + (area.h - used) / 2;
  const out: Segment[] = [];
  for (let s = 0; s < count; s++) {
    for (let l = 0; l < STAFF.lines; l++) out.push(horizontal(area, top + s * (height + STAFF.gap) + l * STAFF.spacing));
  }
  return out;
}

function cornellLayers(area: Box, weight: number): Layer[] {
  const summaryTop = area.y + area.h - CORNELL.summary;
  const split = area.x + CORNELL.cue;
  if (area.w <= CORNELL.cue || summaryTop <= area.y) return [];
  const frame: Segment[] = [horizontal(area, summaryTop), [r(split), r(area.y), r(split), r(summaryTop)]];
  const lines: Segment[] = [];
  const notes: Box = { x: split, y: area.y, w: area.x + area.w - split, h: summaryTop - area.y };
  for (let y = area.y + CORNELL.line; y < summaryTop - 1e-9; y += CORNELL.line) lines.push(horizontal(notes, y));
  return [
    { width: weight, segments: lines },
    { width: r(weight * 2), segments: frame },
  ];
}

/** Geometria di una pagina. Opzioni fuori dai limiti (vedi `validate`) non vanno passate. */
export function buildSheet(o: PaperOptions): Sheet {
  const [width, height] = pageSize(o.format, o.orientation);
  const area: Box = { x: o.margin, y: o.margin, w: width - 2 * o.margin, h: height - 2 * o.margin };
  const single = (segments: Segment[], w: number = o.weight): Layer[] => [{ width: w, segments }];
  let layers: Layer[];
  switch (o.type) {
    case 'grid4':
    case 'grid5':
    case 'grid10':
      layers = single(gridSegments(area, GRIDS[o.type]));
      break;
    case 'dots':
      // il punto ha diametro pari a tre volte lo spessore, per restare visibile in stampa
      layers = single(dotSegments(area, o.spacing), r(o.weight * 3));
      break;
    case 'iso':
      layers = single(isoSegments(area, o.spacing));
      break;
    case 'millimetre':
      layers = millimetreLayers(area, o.weight);
      break;
    case 'music':
      layers = single(musicSegments(area));
      break;
    case 'cornell':
      layers = cornellLayers(area, o.weight);
      break;
    default:
      layers = single(ruledSegments(area, RULINGS[o.type].bands, RULINGS[o.type].gap));
  }
  return { width, height, layers: layers.filter((l) => l.segments.length > 0) };
}

/** Dati `d` di un path SVG (unità: mm) per un gruppo di segmenti. */
export function svgPath(segments: readonly Segment[]): string {
  return segments.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');
}

/** Punti PDF per millimetro. */
export const PT_PER_MM = 72 / 25.4;

/** Flusso di disegno PDF di una pagina (l'asse y del PDF parte dal basso). */
export function pdfContent(sheet: Sheet, hex: string): string {
  const n = (v: number) => String(Math.round(v * 10000) / 10000);
  const pt = (mm: number) => n(mm * PT_PER_MM);
  const rgb = [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
  const out = [`${rgb} RG`, '1 J'];
  for (const layer of sheet.layers) {
    out.push(`${pt(layer.width)} w`);
    for (const [x1, y1, x2, y2] of layer.segments) out.push(`${pt(x1)} ${pt(sheet.height - y1)} m ${pt(x2)} ${pt(sheet.height - y2)} l`);
    out.push('S');
  }
  return out.join('\n');
}
