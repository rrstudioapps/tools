// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export const SHAPES = ['slab', 'footing', 'column', 'cylinder', 'wall', 'steps'] as const;
export type Shape = (typeof SHAPES)[number];

export type DimKey = 'length' | 'width' | 'thickness' | 'depth' | 'sideA' | 'sideB' | 'height' | 'diameter' | 'steps' | 'rise' | 'tread';

export interface Dim {
  key: DimKey;
  min: number;
  max: number;
  int?: boolean;
}

const m = (key: DimKey): Dim => ({ key, min: 0.01, max: 1000 });
const cm = (key: DimKey): Dim => ({ key, min: 0.1, max: 10_000 });

/** Misure chieste per ogni forma: metri o centimetri come scritto nelle etichette. */
export const DIMS: Record<Shape, readonly Dim[]> = {
  slab: [m('length'), m('width'), cm('thickness')],
  footing: [m('length'), m('width'), cm('depth')],
  column: [cm('sideA'), cm('sideB'), m('height')],
  cylinder: [cm('diameter'), m('height')],
  wall: [m('length'), m('height'), cm('thickness')],
  steps: [{ key: 'steps', min: 1, max: 100, int: true }, cm('rise'), cm('tread'), m('width')],
};

/** Volume in m³ di un solo elemento. */
export function volume(shape: Shape, d: Partial<Record<DimKey, number>>): number {
  const v = (k: DimKey): number => d[k] ?? 0;
  switch (shape) {
    case 'slab':
      return v('length') * v('width') * (v('thickness') / 100);
    case 'footing':
      return v('length') * v('width') * (v('depth') / 100);
    case 'column':
      return (v('sideA') / 100) * (v('sideB') / 100) * v('height');
    case 'cylinder':
      return Math.PI * (v('diameter') / 200) ** 2 * v('height');
    case 'wall':
      return v('length') * v('height') * (v('thickness') / 100);
    case 'steps':
      // gradinata piena: il gradino i-esimo è alto i alzate, in tutto n(n+1)/2 blocchi
      return v('width') * (v('tread') / 100) * (v('rise') / 100) * ((v('steps') * (v('steps') + 1)) / 2);
  }
}

/** Arrotonda per eccesso ignorando il rumore della virgola mobile. */
const ceil = (n: number): number => Math.ceil(n - 1e-9);

/** Sacchi interi necessari; `yieldL` = litri di calcestruzzo resi da un sacco. */
export const bags = (volumeM3: number, yieldL: number): number => ceil((volumeM3 * 1000) / yieldL);

export interface MixInput {
  cement: number;
  sand: number;
  gravel: number;
  /** Volume dei materiali sfusi per ogni m³ di impasto. */
  dryFactor: number;
  /** Densità del cemento sfuso in kg/m³. */
  cementDensity: number;
}

export interface Mix {
  cement: number;
  sand: number;
  gravel: number;
  cementKg: number;
}

/** Ripartisce il volume secco fra i componenti in proporzione alle parti (in volume). */
export function mix(volumeM3: number, i: MixInput): Mix {
  const unit = (volumeM3 * i.dryFactor) / (i.cement + i.sand + i.gravel);
  const cement = unit * i.cement;
  return { cement, sand: unit * i.sand, gravel: unit * i.gravel, cementKg: cement * i.cementDensity };
}
