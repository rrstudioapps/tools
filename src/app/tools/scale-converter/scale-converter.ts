// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Scale di mappe e modellini. La scala 1:N è rappresentata da N (N < 1 per gli ingrandimenti, es. 2:1 = 0,5).
 * Le lunghezze si dividono per N, le aree per N², i volumi per N³.
 */
import { formatNumber, parseDecimal } from '../../shared/decimal';

type Lang = 'it' | 'en';

/** Fattore verso l'unità base (m, m², m³); pollice = 25,4 mm esatti. */
export const UNITS = {
  length: { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
  area: { mm2: 1e-6, cm2: 1e-4, m2: 1, ha: 1e4, km2: 1e6, in2: 0.00064516, ft2: 0.09290304, acre: 4046.8564224 },
  volume: { cm3: 1e-6, ml: 1e-6, l: 1e-3, m3: 1, in3: 0.000016387064, ft3: 0.028316846592 },
} as const;
export type Dimension = keyof typeof UNITS;
export const DIMENSIONS: readonly Dimension[] = ['length', 'area', 'volume'];
export type Direction = 'toScale' | 'toReal';

const EXPONENT: Record<Dimension, number> = { length: 1, area: 2, volume: 3 };
const SYMBOLS: Record<string, string> = { mm2: 'mm²', cm2: 'cm²', m2: 'm²', km2: 'km²', in2: 'in²', ft2: 'ft²', cm3: 'cm³', m3: 'm³', in3: 'in³', ft3: 'ft³', ml: 'mL', l: 'L' };

export const unitSymbol = (unit: string): string => SYMBOLS[unit] ?? unit;
export const unitsOf = (dim: Dimension): string[] => Object.keys(UNITS[dim]);
const factor = (dim: Dimension, unit: string): number => (UNITS[dim] as Record<string, number>)[unit];

const DEFAULT_UNITS: Record<Dimension, { real: string; scaled: string }> = {
  length: { real: 'm', scaled: 'cm' },
  area: { real: 'm2', scaled: 'cm2' },
  volume: { real: 'm3', scaled: 'cm3' },
};

/** L'unità scelta se appartiene alla grandezza, altrimenti quella adatta al lato (reale o in scala). */
export function pickUnit(dim: Dimension, unit: string, side: 'real' | 'scaled'): string {
  return Object.hasOwn(UNITS[dim], unit) ? unit : DEFAULT_UNITS[dim][side];
}

export const MAX_SCALE = 1e9;
export const MAX_VALUE = 1e15;

const positive = (text: string, lang: Lang): number | null => {
  const n = parseDecimal(text, lang);
  return n !== null && n > 0 && n <= MAX_VALUE ? n : null;
};

/** "1:87", "1/87", "87", "2:1" → N; null se non è una scala valida. */
export function parseScale(input: string, lang: Lang): number | null {
  const parts = input.split(/[:/]/);
  if (parts.length > 2) return null;
  const a = parts.length === 2 ? positive(parts[0], lang) : 1;
  const b = positive(parts[parts.length - 1], lang);
  if (a === null || b === null) return null;
  const n = b / a;
  return n >= 1 / MAX_SCALE && n <= MAX_SCALE ? n : null;
}

/** Misura non negativa digitata. */
export function parseMeasure(input: string, lang: Lang): number | null {
  const n = parseDecimal(input, lang);
  return n !== null && n >= 0 && n <= MAX_VALUE ? n : null;
}

/** Numero con circa sei cifre significative, senza perdere le misure piccole. */
export function formatValue(n: number, lang: Lang): string {
  const digits = n === 0 ? 0 : Math.floor(Math.log10(Math.abs(n)));
  return formatNumber(n, lang, Math.max(2, Math.min(12, 5 - digits)));
}

export function scaleLabel(n: number, lang: Lang): string {
  return n >= 1 ? `1:${formatValue(n, lang)}` : `${formatValue(1 / n, lang)}:1`;
}

export function convert(value: number, n: number, dim: Dimension, direction: Direction, from: string, to: string): number {
  const k = n ** EXPONENT[dim];
  const base = value * factor(dim, from);
  return (direction === 'toScale' ? base / k : base * k) / factor(dim, to);
}

/** La stessa misura convertita in tutte le unità della grandezza. */
export function allUnits(value: number, n: number, dim: Dimension, direction: Direction, from: string): { unit: string; value: number }[] {
  return unitsOf(dim).map((unit) => ({ unit, value: convert(value, n, dim, direction, from, unit) }));
}

/** Unità metrica leggibile per una lunghezza in metri. */
export function readableLength(meters: number): { unit: string; value: number } {
  const unit = meters < 0.01 ? 'mm' : meters < 1 ? 'cm' : meters < 1000 ? 'm' : 'km';
  return { unit, value: meters / UNITS.length[unit] };
}

/** Scala dal rapporto fra misura reale e misura in scala; null se fuori limiti. */
export function scaleFromMeasures(real: number, realUnit: string, model: number, modelUnit: string): number | null {
  if (real <= 0 || model <= 0) return null;
  const n = (real * factor('length', realUnit)) / (model * factor('length', modelUnit));
  // toglie il rumore della virgola mobile (87 invece di 86,99999999999999)
  return n >= 1 / MAX_SCALE && n <= MAX_SCALE ? Number(n.toPrecision(12)) : null;
}

export interface Preset {
  n: number;
  /** Nome modellistico, dove è d'uso. */
  tag?: string;
}

export const PRESETS: readonly Preset[] = [
  { n: 1 }, { n: 10 }, { n: 12 }, { n: 18 }, { n: 20 }, { n: 24 }, { n: 32 }, { n: 35 }, { n: 43 }, { n: 48 }, { n: 50 },
  { n: 64 }, { n: 72 }, { n: 76.2, tag: 'OO' }, { n: 87, tag: 'H0' }, { n: 100 }, { n: 120, tag: 'TT' }, { n: 144 },
  { n: 160, tag: 'N' }, { n: 200 }, { n: 220, tag: 'Z' }, { n: 500 }, { n: 1000 }, { n: 5000 }, { n: 10000 },
  { n: 25000 }, { n: 50000 }, { n: 100000 }, { n: 200000 },
];

/** Scala comune più vicina (in rapporto) e scarto percentuale di n rispetto a essa. */
export function nearestPreset(n: number): { preset: Preset; deviation: number } {
  const distance = (p: Preset) => Math.abs(Math.log(n / p.n));
  const preset = PRESETS.reduce((best, p) => (distance(p) < distance(best) ? p : best));
  return { preset, deviation: ((n - preset.n) / preset.n) * 100 };
}
