// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Taglie di anelli, scarpe e abbigliamento.
 * Anelli: ISO 8653 (la misura è la circonferenza interna in mm), US (diametro = 0,458″ + 0,032″ per misura),
 * UK/BS 6820 (lettera C = 40 mm, 1,25 mm per lettera). Scarpe: punto di Parigi (2/3 cm) e barleycorn (1/3 di pollice).
 */

export type RingSystem = 'diameter' | 'circumference' | 'it' | 'us' | 'uk';
export type ShoeSystem = 'cm' | 'eu' | 'uk' | 'usm' | 'usw';
export type Gender = 'women' | 'men';

export const RING_SYSTEMS: readonly RingSystem[] = ['diameter', 'circumference', 'it', 'us', 'uk'];
export const SHOE_SYSTEMS: readonly ShoeSystem[] = ['cm', 'eu', 'uk', 'usm', 'usw'];

/** Limiti di circonferenza interna coperti, in mm. */
export const RING_MIN = 37.5;
export const RING_MAX = 76;
/** Limiti di lunghezza del piede (taglie da adulto), in cm. */
export const FOOT_MIN = 20;
export const FOOT_MAX = 33;

const US_BASE = 0.458 * 25.4;
const US_STEP = 0.032 * 25.4;
const UK_BASE = 37.5;
const UK_STEP = 1.25;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const roundTo = (n: number, step: number): number => Math.round(n / step) * step;

/** «M», «m½», «M 1/2», «M.5» → indice in lettere (A = 0, mezze misure .5); null se non valido. */
export function parseUkRing(text: string): number | null {
  const m = text.trim().toUpperCase().match(/^([A-Z])\s*(½|1\/2|[.,]5)?$/);
  return m ? LETTERS.indexOf(m[1]) + (m[2] ? 0.5 : 0) : null;
}

/** Circonferenza → misura UK alla mezza più vicina; null oltre la Z½. */
export function ukRing(circumference: number): string | null {
  const index = roundTo((circumference - UK_BASE) / UK_STEP, 0.5);
  if (index < 0 || index > 25.5) return null;
  return LETTERS[Math.floor(index)] + (index % 1 ? '½' : '');
}

/** Circonferenza interna in mm da una misura in uno dei sistemi (il valore UK è l'indice di parseUkRing). */
export function ringCircumference(system: RingSystem, value: number): number | null {
  const c = {
    diameter: value * Math.PI,
    circumference: value,
    it: value + 40,
    us: (US_BASE + US_STEP * value) * Math.PI,
    uk: UK_BASE + UK_STEP * value,
  }[system];
  // tolleranza per gli arrotondamenti della virgola mobile ai due estremi
  return c >= RING_MIN - 1e-9 && c <= RING_MAX + 1e-9 ? c : null;
}

export interface RingSizes {
  circumference: number;
  diameter: number;
  /** ISO 8653: circonferenza al millimetro. */
  iso: number;
  /** Misura italiana (circonferenza − 40) al mezzo punto; null sotto l'1. */
  it: number | null;
  /** Misura US al quarto; null sotto lo 0. */
  us: number | null;
  uk: string | null;
}

export function ringSizes(circumference: number): RingSizes {
  const it = roundTo(circumference - 40, 0.5);
  const us = roundTo((circumference / Math.PI - US_BASE) / US_STEP, 0.25);
  return {
    circumference,
    diameter: circumference / Math.PI,
    iso: Math.round(circumference),
    it: it >= 1 ? it : null,
    us: us >= 0 ? us : null,
    uk: ukRing(circumference),
  };
}

/** La forma calza di norma circa 1,5 cm più del piede. */
const ALLOWANCE = 1.5;
const BARLEYCORN_OFFSET: Record<'uk' | 'usm' | 'usw', number> = { uk: 25, usm: 24, usw: 22.5 };

/** Lunghezza del piede in cm da una taglia; null fuori dall'intervallo da adulto. */
export function footLength(system: ShoeSystem, value: number): number | null {
  const cm =
    system === 'cm'
      ? value
      : system === 'eu'
        ? value / 1.5 - ALLOWANCE
        : ((value + BARLEYCORN_OFFSET[system]) / 3) * 2.54 - ALLOWANCE;
  return cm >= FOOT_MIN && cm <= FOOT_MAX ? cm : null;
}

export interface ShoeSizes {
  cm: number;
  eu: number;
  uk: number;
  usm: number;
  usw: number;
}

export function shoeSizes(cm: number): ShoeSizes {
  const last = cm + ALLOWANCE;
  const barleycorns = (last / 2.54) * 3;
  return {
    cm,
    eu: roundTo(last * 1.5, 0.5),
    uk: roundTo(barleycorns - BARLEYCORN_OFFSET.uk, 0.5),
    usm: roundTo(barleycorns - BARLEYCORN_OFFSET.usm, 0.5),
    usw: roundTo(barleycorns - BARLEYCORN_OFFSET.usw, 0.5),
  };
}

export interface ClothingRow {
  letter: string;
  it: number;
  fr: number;
  de: number;
  uk: number;
  us: number;
  /** Misure del corpo indicative in cm. */
  chest: number;
  waist: number;
  hips: number;
}

const rows = (data: [string, number, number, number, number, number, number, number, number][]): ClothingRow[] =>
  data.map(([letter, it, fr, de, uk, us, chest, waist, hips]) => ({ letter, it, fr, de, uk, us, chest, waist, hips }));

export const CLOTHING: Record<Gender, readonly ClothingRow[]> = {
  women: rows([
    ['XS', 38, 34, 32, 6, 2, 80, 62, 88],
    ['S', 40, 36, 34, 8, 4, 84, 66, 92],
    ['M', 42, 38, 36, 10, 6, 88, 70, 96],
    ['M', 44, 40, 38, 12, 8, 92, 74, 100],
    ['L', 46, 42, 40, 14, 10, 96, 78, 104],
    ['XL', 48, 44, 42, 16, 12, 100, 82, 108],
    ['XXL', 50, 46, 44, 18, 14, 106, 88, 113],
    ['3XL', 52, 48, 46, 20, 16, 112, 94, 118],
  ]),
  men: rows([
    ['XS', 44, 44, 44, 34, 34, 88, 76, 92],
    ['S', 46, 46, 46, 36, 36, 92, 80, 96],
    ['M', 48, 48, 48, 38, 38, 96, 84, 100],
    ['L', 50, 50, 50, 40, 40, 100, 88, 104],
    ['XL', 52, 52, 52, 42, 42, 104, 92, 108],
    ['XXL', 54, 54, 54, 44, 44, 108, 96, 112],
    ['XXL', 56, 56, 56, 46, 46, 112, 100, 116],
    ['3XL', 58, 58, 58, 48, 48, 116, 104, 120],
  ]),
};

export interface Measures {
  chest: number | null;
  waist: number | null;
  hips: number | null;
}

export interface Suggestion {
  /** Riga della tabella; -1 se almeno una misura supera l'ultima taglia. */
  index: number;
  /** Le misure date cadono in taglie diverse (si prende la più grande). */
  mixed: boolean;
}

/** La taglia più piccola che contiene tutte le misure date; null se non ce n'è nessuna. */
export function suggestSize(gender: Gender, measures: Measures): Suggestion | null {
  const table = CLOTHING[gender];
  const found: number[] = [];
  for (const key of ['chest', 'waist', 'hips'] as const) {
    const value = measures[key];
    if (value === null) continue;
    found.push(table.findIndex((r) => r[key] >= value));
  }
  if (found.length === 0) return null;
  const index = found.includes(-1) ? -1 : Math.max(...found);
  return { index, mixed: new Set(found).size > 1 };
}
