// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export const SHAPES = ['box', 'vertical', 'horizontal', 'sphere', 'cone', 'pool'] as const;
export type Shape = (typeof SHAPES)[number];

export type DimKey = 'length' | 'width' | 'height' | 'diameter' | 'bottom' | 'top' | 'shallow' | 'deep';

export const DIMS: Record<Shape, readonly DimKey[]> = {
  box: ['length', 'width', 'height'],
  vertical: ['diameter', 'height'],
  horizontal: ['diameter', 'length'],
  sphere: ['diameter'],
  cone: ['bottom', 'top', 'height'],
  pool: ['length', 'width', 'shallow', 'deep'],
};

/** Misure che possono valere zero: la punta di un cono, il lato basso di una piscina a rampa. */
export const MAY_BE_ZERO: readonly DimKey[] = ['bottom', 'top', 'shallow'];

export const LENGTH_UNITS = { cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 } as const;
export type LengthUnit = keyof typeof LENGTH_UNITS;

export const US_GALLON_L = 3.785411784;
export const IMP_GALLON_L = 4.54609;

/** Portate in litri al minuto. */
export const FLOW_UNITS = { lmin: 1, m3h: 1000 / 60, galmin: US_GALLON_L } as const;
export type FlowUnit = keyof typeof FLOW_UNITS;

/** Misure in metri. */
export type Dims = Partial<Record<DimKey, number>>;

/** null se la combinazione di misure non descrive un solido. */
export function checkShape(shape: Shape, d: Dims): 'cone' | 'pool' | null {
  if (shape === 'cone' && !(d.bottom || d.top)) return 'cone';
  if (shape === 'pool' && (!d.deep || (d.shallow ?? 0) > d.deep)) return 'pool';
  return null;
}

/** Livello massimo dell'acqua, misurato dal punto più basso. */
export function maxLevel(shape: Shape, d: Dims): number {
  if (shape === 'horizontal' || shape === 'sphere') return d.diameter ?? 0;
  if (shape === 'pool') return d.deep ?? 0;
  return d.height ?? 0;
}

/** Volume in m³ fino al livello `h` (metri dal punto più basso, limitato fra 0 e il massimo). */
export function volumeAt(shape: Shape, d: Dims, level: number): number {
  const h = Math.min(Math.max(level, 0), maxLevel(shape, d));
  const v = (k: DimKey): number => d[k] ?? 0;
  const r = v('diameter') / 2;
  switch (shape) {
    case 'box':
      return v('length') * v('width') * h;
    case 'vertical':
      return Math.PI * r * r * h;
    case 'horizontal': {
      // area del segmento circolare per la lunghezza del serbatoio
      const cos = Math.min(Math.max((r - h) / r, -1), 1);
      return v('length') * (r * r * Math.acos(cos) - (r - h) * Math.sqrt(Math.max(2 * r * h - h * h, 0)));
    }
    case 'sphere':
      return (Math.PI * h * h * (3 * r - h)) / 3;
    case 'cone': {
      // tronco di cono dal fondo fino al livello
      const r1 = v('bottom') / 2;
      const at = r1 + ((v('top') / 2 - r1) * h) / v('height');
      return (Math.PI * h * (r1 * r1 + r1 * at + at * at)) / 3;
    }
    case 'pool': {
      // fondo in pendenza uniforme su tutta la lunghezza: sotto il lato basso l'acqua è un prisma triangolare
      const slope = v('deep') - v('shallow');
      const base = v('width') * v('length');
      if (h < slope) return (base * h * h) / (2 * slope);
      return base * (slope / 2 + (h - slope));
    }
  }
}

export const capacity = (shape: Shape, d: Dims): number => volumeAt(shape, d, maxLevel(shape, d));

/** «1 h 5 min», «3 min 20 s», «45 s». */
export function formatDuration(minutes: number): string {
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) {
    const rounded = Math.round(total / 60);
    return `${Math.floor(rounded / 60)} h ${rounded % 60} min`;
  }
  return m ? `${m} min ${s} s` : `${s} s`;
}
