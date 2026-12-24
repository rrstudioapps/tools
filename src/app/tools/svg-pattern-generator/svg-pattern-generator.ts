// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isHexColor } from '../image-redact/image-redact';

export const PATTERNS = ['dots', 'stripes', 'grid', 'waves', 'triangles', 'hexagons', 'zigzag', 'crosses', 'circles'] as const;
export type PatternType = (typeof PATTERNS)[number];

export interface PatternSettings {
  type: PatternType;
  /** Passo del motivo in pixel. */
  step: number;
  /** Spessore della linea, o diametro del punto, in pixel. */
  thickness: number;
  /** Rotazione in gradi: solo i valori di `anglesFor`. */
  angle: number;
  color: string;
  background: string;
  transparent: boolean;
}

export const LIMITS = {
  step: { min: 8, max: 200 },
  thickness: { min: 1, max: 100 },
  scale: { min: 1, max: 8 },
} as const;

export const DEFAULT_SETTINGS: PatternSettings = {
  type: 'dots',
  step: 32,
  thickness: 8,
  angle: 0,
  color: '#1d3557',
  background: '#f1faee',
  transparent: false,
};

/**
 * Inclinazioni (n, m) con tangente m/n: solo con un rapporto fra interi un reticolo quadrato ruotato
 * torna a ripetersi in orizzontale e verticale, quindi la piastrella resta continua.
 */
const SLOPES: readonly [number, number][] = [[1, 0], [3, 1], [2, 1], [3, 2], [1, 1], [2, 3], [1, 2], [1, 3]];

export interface Angle {
  deg: number;
  n: number;
  m: number;
  quadrant: number;
}

const SQUARE_ANGLES: readonly Angle[] = [0, 1, 2, 3].flatMap((quadrant) =>
  SLOPES.map(([n, m]) => ({ deg: Math.round((quadrant * 90 + (Math.atan2(m, n) * 180) / Math.PI) * 10) / 10, n, m, quadrant })),
);

/** Il nido d'ape ha lati in rapporto irrazionale: si può ruotare solo di angoli retti. */
export function anglesFor(type: PatternType): readonly Angle[] {
  return type === 'hexagons' ? SQUARE_ANGLES.filter((a) => a.m === 0) : SQUARE_ANGLES;
}

/** L'angolo consentito più vicino a quello chiesto. */
export function snapAngle(type: PatternType, deg: number): Angle {
  const d = Number.isFinite(deg) ? ((deg % 360) + 360) % 360 : 0;
  const distance = (a: Angle) => Math.min(Math.abs(a.deg - d), 360 - Math.abs(a.deg - d));
  return anglesFor(type).reduce((best, a) => (distance(a) < distance(best) ? a : best));
}

export function clampInt(value: unknown, key: keyof typeof LIMITS, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, Math.round(n)));
}

/** Oltre questo spessore le forme si fonderebbero in una campitura piena. */
export function maxThickness(type: PatternType, step: number): number {
  return Math.min(LIMITS.thickness.max, type === 'dots' ? step : Math.floor(step / 2));
}

const num = (v: number): string => String(Number(v.toFixed(4)));

/** Le forme di una cella w×h; possono sporgere di meno di una cella, le copie vicine completano il disegno. */
function cellShapes(type: PatternType, w: number, h: number, t: number, color: string): string {
  const stroke = (d: string, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${num(t)}"${extra}/>`;
  const cx = num(w / 2);
  const cy = num(h / 2);
  switch (type) {
    case 'dots':
      return `<circle cx="${cx}" cy="${cy}" r="${num(t / 2)}" fill="${color}"/>`;
    case 'stripes':
      // le linee sporgono di un pixel: sovrapposte non lasciano fessure fra una cella e l'altra
      return stroke(`M-1 ${cy}H${num(w + 1)}`);
    case 'grid':
      return stroke(`M-1 ${cy}H${num(w + 1)}M${cx} -1V${num(h + 1)}`);
    case 'waves':
      return stroke(`M0 ${cy}Q${num(w / 4)} 0 ${cx} ${cy}T${num(w)} ${cy}`, ' stroke-linecap="round"');
    case 'triangles':
      return stroke(`M0 ${num(h)}L${cx} 0L${num(w)} ${num(h)}Z`);
    case 'hexagons':
      return [
        [0, 0],
        [w / 2, h / 2],
      ]
        .map(([x, y]) => {
          const r = h / 3;
          const p = [[0, -r], [w / 2, -r / 2], [w / 2, r / 2], [0, r], [-w / 2, r / 2], [-w / 2, -r / 2]];
          return stroke(`M${p.map(([dx, dy]) => `${num(x + dx)} ${num(y + dy)}`).join('L')}Z`);
        })
        .join('');
    case 'zigzag': {
      const low = num(h * 0.75);
      const high = num(h * 0.25);
      return stroke(`M${num(-w / 2)} ${high}L0 ${low}L${cx} ${high}L${num(w)} ${low}L${num(w * 1.5)} ${high}`);
    }
    case 'crosses': {
      const a = w / 4;
      return stroke(`M${num(w / 2 - a)} ${cy}H${num(w / 2 + a)}M${cx} ${num(h / 2 - a)}V${num(h / 2 + a)}`);
    }
    case 'circles':
      return `<circle cx="${cx}" cy="${cy}" r="${num(w * 0.35)}" fill="none" stroke="${color}" stroke-width="${num(t)}"/>`;
  }
}

export interface Tile {
  svg: string;
  /** Lati della piastrella in pixel (interi), prima dell'ingrandimento. */
  width: number;
  height: number;
}

/** La piastrella ripetibile del motivo; `scale` ingrandisce solo le dimensioni di uscita. */
export function buildTile(s: PatternSettings, scale = 1): Tile {
  const step = clampInt(s.step, 'step', DEFAULT_SETTINGS.step);
  const type = s.type;
  const color = isHexColor(s.color) ? s.color : DEFAULT_SETTINGS.color;
  const background = isHexColor(s.background) ? s.background : DEFAULT_SETTINGS.background;
  const angle = snapAngle(type, s.angle);
  const hyp = Math.hypot(angle.n, angle.m);
  let cellW = step;
  let cellH = step;
  let width: number;
  let height: number;
  if (type === 'hexagons') {
    cellH = Math.round(step * Math.sqrt(3));
    [width, height] = angle.quadrant % 2 ? [cellH, cellW] : [cellW, cellH];
  } else {
    // lato intero della piastrella, e il passo vero ricavato da quello
    width = height = Math.round(step * hyp);
    cellW = cellH = width / hyp;
  }
  let cos = angle.n / hyp;
  let sin = angle.m / hyp;
  for (let q = 0; q < angle.quadrant; q++) [cos, sin] = [-sin, cos];

  const thickness = Math.min(clampInt(s.thickness, 'thickness', DEFAULT_SETTINGS.thickness), maxThickness(type, step));
  // celle che coprono la piastrella: angoli riportati nel sistema ruotato, più una cella di margine
  const corners = [[0, 0], [width, 0], [0, height], [width, height]];
  const us = corners.map(([x, y]) => x * cos + y * sin);
  const vs = corners.map(([x, y]) => -x * sin + y * cos);
  const range = (values: number[], side: number) => {
    const from = Math.floor(Math.min(...values) / side + 1e-6) - 1;
    const to = Math.ceil(Math.max(...values) / side - 1e-6);
    return Array.from({ length: to - from + 1 }, (_, i) => (from + i) * side);
  };
  const uses = range(vs, cellH)
    .flatMap((y) => range(us, cellW).map((x) => `<use href="#c" x="${num(x)}" y="${num(y)}"/>`))
    .join('');
  const k = clampInt(scale, 'scale', 1);
  const transform = angle.deg === 0 ? '' : ` transform="matrix(${[cos, sin, -sin, cos].map((v) => v.toFixed(8)).join(' ')} 0 0)"`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width * k}" height="${height * k}" viewBox="0 0 ${width} ${height}">` +
    `<defs><g id="c">${cellShapes(type, cellW, cellH, thickness, color)}</g></defs>` +
    (s.transparent ? '' : `<rect width="${width}" height="${height}" fill="${background}"/>`) +
    `<g${transform}>${uses}</g></svg>`;
  return { svg, width, height };
}

export function dataUri(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function cssSnippet(s: PatternSettings, tile: Tile): string {
  return [
    ...(s.transparent ? [] : [`background-color: ${isHexColor(s.background) ? s.background : DEFAULT_SETTINGS.background};`]),
    `background-image: url("${dataUri(tile.svg)}");`,
    `background-size: ${tile.width}px ${tile.height}px;`,
  ].join('\n');
}
