// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { formatNumber, parseDecimal } from '../../shared/decimal';

type Lang = 'it' | 'en';

// --- unità e ingredienti -------------------------------------------------------------------------------------

export type CupStandard = 'us' | 'metric';
export const UNITS = ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'floz', 'cup', 'tbsp', 'tsp'] as const;
export type Unit = (typeof UNITS)[number];

/** Grammi per unità di peso. */
const MASS: Partial<Record<Unit, number>> = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };

/** Millilitri per unità di volume; tazza, cucchiaio e cucchiaino dipendono dallo standard. */
export function unitMl(unit: Unit, std: CupStandard): number | null {
  const us = std === 'us';
  switch (unit) {
    case 'ml': return 1;
    case 'l': return 1000;
    case 'floz': return 29.5735295625;
    case 'cup': return us ? 236.5882365 : 250;
    case 'tbsp': return us ? 14.78676478125 : 15;
    case 'tsp': return us ? 4.92892159375 : 5;
    default: return null;
  }
}

/** Densità apparente indicativa in g/ml (le polveri non pressate, lo zucchero di canna pressato). */
export const INGREDIENTS = {
  water: 1,
  milk: 1.03,
  cream: 1,
  yogurt: 1.03,
  oliveoil: 0.92,
  seedoil: 0.92,
  butter: 0.96,
  honey: 1.42,
  flour: 0.53,
  wholeflour: 0.55,
  semolina: 0.7,
  cornstarch: 0.54,
  sugar: 0.85,
  icingsugar: 0.51,
  brownsugar: 0.93,
  cocoa: 0.36,
  salt: 1.2,
  rice: 0.78,
  oats: 0.38,
  breadcrumbs: 0.46,
  almondflour: 0.41,
  parmesan: 0.42,
} as const;
export type Ingredient = keyof typeof INGREDIENTS | 'custom';
export const INGREDIENT_IDS: readonly Ingredient[] = [...(Object.keys(INGREDIENTS) as (keyof typeof INGREDIENTS)[]), 'custom'];

export const MAX_AMOUNT = 1_000_000;

/** Converte `amount` da `from` a ogni unità, passando da millilitri e grammi con la densità data. */
export function convertAll(amount: number, from: Unit, density: number, std: CupStandard): Record<Unit, number> {
  const mass = MASS[from];
  const ml = mass !== undefined ? (amount * mass) / density : amount * unitMl(from, std)!;
  const grams = ml * density;
  return Object.fromEntries(
    UNITS.map((u) => [u, MASS[u] !== undefined ? grams / MASS[u]! : ml / unitMl(u, std)!]),
  ) as Record<Unit, number>;
}

/** Numero da cucina: meno decimali quanto più è grande. */
export function formatQty(n: number, lang: Lang): string {
  const abs = Math.abs(n);
  return formatNumber(n, lang, abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 0.1 ? 2 : 3);
}

// --- forno ---------------------------------------------------------------------------------------------------

export type OvenUnit = 'c' | 'fan' | 'f' | 'gas';
/** Differenza convenzionale fra forno statico e ventilato. */
export const FAN_DELTA = 20;
/** Scala del gas britannica: tacca, °C statico. */
export const GAS_MARKS: readonly (readonly [string, number])[] = [
  ['¼', 110], ['½', 130], ['1', 140], ['2', 150], ['3', 170], ['4', 180], ['5', 190], ['6', 200], ['7', 220], ['8', 230], ['9', 240],
];

export interface OvenResult {
  c: number;
  fan: number;
  f: number;
  /** null se fuori dalla scala del gas. */
  gas: string | null;
}

/** Temperatura in tutte le scale; `value` per il gas è l'indice in GAS_MARKS. null se fuori da 0–350 °C statici. */
export function oven(value: number, unit: OvenUnit): OvenResult | null {
  let c: number;
  if (unit === 'gas') {
    const mark = GAS_MARKS[value];
    if (!mark) return null;
    c = mark[1];
  } else c = unit === 'c' ? value : unit === 'fan' ? value + FAN_DELTA : ((value - 32) * 5) / 9;
  if (!(c >= 0 && c <= 350)) return null;
  let gas: string | null = null;
  if (c >= GAS_MARKS[0][1] - 5 && c <= GAS_MARKS[GAS_MARKS.length - 1][1] + 5) {
    gas = GAS_MARKS.reduce((best, m) => (Math.abs(m[1] - c) < Math.abs(best[1] - c) ? m : best))[0];
  }
  return { c: Math.round(c), fan: Math.round(Math.max(0, c - FAN_DELTA)), f: Math.round((c * 9) / 5 + 32), gas };
}

// --- dosi di una ricetta -------------------------------------------------------------------------------------

export const MAX_RECIPE_CHARS = 4000;

const GLYPHS: Record<string, number> = { '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 };
const G = Object.keys(GLYPHS).join('');
// «1 1/2», «1½», «3/4», «½», «1,5», «1.000»
const NUM = `(?:\\d+\\s+\\d+/\\d+|\\d+\\s?[${G}]|\\d+/\\d+|[${G}]|\\d+(?:[.,]\\d+)*)`;
const QTY = `${NUM}(?:\\s?[-–]\\s?${NUM})?`;
const UNIT_WORDS =
  'kg|g|gr|grammi|grams?|mg|ml|cl|dl|l|litri|litro|liters?|litres?|cucchiai(?:o|ni|no)?|tazz[ae]|bicchier[ei]|cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|uov[ao]|eggs?|bustin[ae]|spicchi[o]?|cloves?|fett[ae]|slices?|pizzic[oh]i?|pinch(?:es)?';
/** Parole che dopo un numero a inizio riga indicano tempi, temperature o misure: non si scalano. */
const NOT_QTY = /^\s*(?:°|º|'|′|gradi|degrees|[CF]\b|min\b|minut|ore\b|ora\b|hours?\b|h\b|sec|cm\b|mm\b|inch|%|[x×]\s?\d)/i;

/** «Persone: 4», «Tempo: 30», «Forno: 180»: numeri in fondo alla riga che non sono quantità. */
const NOT_LABEL = /person|porzion|dosi|serv|yield|portion|temp|time|cottura|cook|prep|forno|oven|bake|ripos|rest|teglia|stampo|pan\b|tin\b/i;

/** Valore di un numero scritto in una ricetta. */
export function readQty(text: string, lang: Lang): number | null {
  const t = text.trim();
  let m = t.match(new RegExp(`^(\\d+)\\s?([${G}])$`));
  if (m) return Number(m[1]) + GLYPHS[m[2]];
  if (t in GLYPHS) return GLYPHS[t];
  m = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (m) return Number(m[3]) === 0 ? null : Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]);
  // «0.500» è mezzo anche in italiano: nessuno scrive le migliaia cominciando da zero
  if (/^0[.,]\d+$/.test(t)) return Number(t.replace(',', '.'));
  return parseDecimal(t, lang);
}

const FRACTIONS: readonly (readonly [number, string])[] = [
  [1 / 8, '1/8'], [1 / 4, '1/4'], [1 / 3, '1/3'], [1 / 2, '1/2'], [2 / 3, '2/3'], [3 / 4, '3/4'],
];

/** Scrive una quantità; se l'originale era una frazione e il risultato lo consente, resta una frazione. */
function writeQty(n: number, lang: Lang, asFraction: boolean): string {
  if (asFraction) {
    const whole = Math.floor(n + 0.005);
    const rest = n - whole;
    if (Math.abs(rest) < 0.006) return String(whole);
    const f = FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.006);
    if (f) return whole ? `${whole} ${f[1]}` : f[1];
  }
  return formatQty(n, lang);
}

export interface Scaled {
  text: string;
  /** Quante quantità sono state cambiate. */
  count: number;
}

/**
 * Moltiplica per `factor` le quantità di una ricetta: il numero all'inizio di una riga (dopo l'eventuale punto elenco)
 * e i numeri seguiti da un'unità. Numerazione dei passaggi, tempi, temperature e misure restano come sono.
 */
export function scaleRecipe(text: string, factor: number, lang: Lang): Scaled {
  let count = 0;
  const scale = (qty: string): string => {
    const parts = qty.split(/\s?[-–]\s?/);
    const values = parts.map((p) => readQty(p, lang));
    if (values.some((v) => v === null)) return qty;
    count++;
    return values.map((v, i) => writeQty(v! * factor, lang, new RegExp(`[/${G}]`).test(parts[i]))).join('-');
  };
  const lead = new RegExp(`^(\\s*(?:[-*•·]\\s*)?)(${QTY})(?![\\d/])`);
  const labelled = new RegExp(`^([^\\d${G}:]*:\\s*)(${QTY})(\\s*)$`);
  const withUnit = new RegExp(`(?<![\\d.,/${G}])(${QTY})(?=\\s?(?:${UNIT_WORDS})(?![\\p{L}]))`, 'giu');
  const lines = text.slice(0, MAX_RECIPE_CHARS).split('\n').map((line) => {
    // «1. Mescola» o «2) Inforna»: numerazione, non quantità
    const marker = line.match(/^\s*\d+[.)](?=\s)/)?.[0] ?? '';
    let body = line.slice(marker.length);
    // «Uova: 3»
    const l = body.match(labelled);
    if (l) return NOT_LABEL.test(l[1]) ? line : marker + l[1] + scale(l[2]) + l[3];
    let head = '';
    const m = marker ? null : body.match(lead);
    if (m && !NOT_QTY.test(body.slice(m[0].length))) {
      head = m[1] + scale(m[2]);
      body = body.slice(m[0].length);
    }
    return marker + head + body.replace(withUnit, (q: string) => scale(q));
  });
  return { text: lines.join('\n'), count };
}

// --- teglie --------------------------------------------------------------------------------------------------

export type PanShape = 'round' | 'square' | 'rect';
export interface Pan {
  shape: PanShape;
  /** Diametro, lato o primo lato, in cm. */
  a: number;
  /** Secondo lato (solo rettangolare). */
  b: number;
}

export const MAX_PAN_CM = 200;

/** Area del fondo in cm², null se le misure non sono valide. */
export function panArea(p: Pan): number | null {
  const ok = (n: number) => n > 0 && n <= MAX_PAN_CM;
  if (!ok(p.a) || (p.shape === 'rect' && !ok(p.b))) return null;
  if (p.shape === 'round') return Math.PI * (p.a / 2) ** 2;
  return p.a * (p.shape === 'rect' ? p.b : p.a);
}
