// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { fromLinear, parseColor, rgbToOklab, toHexOpaque, toLinear } from '../color-converter/color-convert';

export type CvdType = 'protan' | 'deutan' | 'tritan' | 'achroma';
export const CVD_TYPES: readonly CvdType[] = ['protan', 'deutan', 'tritan', 'achroma'];

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Matrice 3×3 per righe, da applicare a RGB lineare. */
type Matrix = readonly number[];

// Valori di libDaltonLens (pubblico dominio), in RGB lineare sRGB.
/** Viénot, Brettel e Mollon 1999: basta una matrice per protanopia e deuteranopia. */
const PROTAN: Matrix = [0.11238, 0.88762, 0, 0.11238, 0.88762, 0, 0.00401, -0.00401, 1];
const DEUTAN: Matrix = [0.29275, 0.70725, 0, 0.29275, 0.70725, 0, -0.02234, 0.02234, 1];
/** Brettel, Viénot e Mollon 1997: per la tritanopia servono due semipiani. */
const TRITAN_1: Matrix = [1.01277, 0.13548, -0.14826, -0.01243, 0.86812, 0.14431, 0.07589, 0.805, 0.11911];
const TRITAN_2: Matrix = [0.93678, 0.18979, -0.12657, 0.06154, 0.81526, 0.1232, -0.37562, 1.12767, 0.24796];
const TRITAN_NORMAL = [0.03901, -0.02788, -0.01113] as const;
/** Acromatopsia: solo la luminanza relativa (ITU-R BT.709). */
const ACHROMA: Matrix = [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722];

function matrixFor(type: CvdType, r: number, g: number, b: number): Matrix {
  switch (type) {
    case 'protan':
      return PROTAN;
    case 'deutan':
      return DEUTAN;
    case 'tritan':
      return r * TRITAN_NORMAL[0] + g * TRITAN_NORMAL[1] + b * TRITAN_NORMAL[2] >= 0 ? TRITAN_1 : TRITAN_2;
    case 'achroma':
      return ACHROMA;
  }
}

/** Tabelle per non ricalcolare le potenze su ogni pixel. */
const LINEAR = Array.from({ length: 256 }, (_, i) => toLinear(i));
const STEPS = 65535;
const ENCODED = Uint8ClampedArray.from({ length: STEPS + 1 }, (_, i) => Math.round(fromLinear(i / STEPS)));
const encode = (x: number): number => ENCODED[x <= 0 ? 0 : x >= 1 ? STEPS : Math.round(x * STEPS)]!;

/** Colore sRGB (canali interi 0-255) come lo vede chi ha il tipo di daltonismo indicato. */
export function simulateColor(c: Rgb, type: CvdType): Rgb {
  const r = LINEAR[c.r]!;
  const g = LINEAR[c.g]!;
  const b = LINEAR[c.b]!;
  const m = matrixFor(type, r, g, b);
  const out = (row: number): number => Math.min(255, Math.max(0, Math.round(fromLinear(m[row]! * r + m[row + 1]! * g + m[row + 2]! * b))));
  return { r: out(0), g: out(3), b: out(6) };
}

/** Come simulateColor su un buffer RGBA: restituisce una copia, l'alfa resta invariata. */
export function simulatePixels(data: Uint8ClampedArray, type: CvdType): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = LINEAR[data[i]!]!;
    const g = LINEAR[data[i + 1]!]!;
    const b = LINEAR[data[i + 2]!]!;
    const m = matrixFor(type, r, g, b);
    out[i] = encode(m[0]! * r + m[1]! * g + m[2]! * b);
    out[i + 1] = encode(m[3]! * r + m[4]! * g + m[5]! * b);
    out[i + 2] = encode(m[6]! * r + m[7]! * g + m[8]! * b);
    out[i + 3] = data[i + 3]!;
  }
  return out;
}

export const MAX_PALETTE = 24;

export interface Palette {
  colors: string[];
  /** Pezzi di testo che non sono un colore CSS. */
  invalid: string[];
  /** Vero se c'erano più di MAX_PALETTE colori. */
  truncated: boolean;
}

/**
 * Colori da un testo libero: uno per riga o separati da «;»; gli esadecimali e i nomi anche da spazi o virgole
 * (le funzioni come rgb(…) contengono virgole, quindi si leggono intere). L'opacità si ignora; i doppioni si tolgono.
 */
export function parsePalette(text: string): Palette {
  const colors: string[] = [];
  const invalid: string[] = [];
  const add = (raw: string): boolean => {
    const p = parseColor(raw);
    if (!p) return false;
    const hex = toHexOpaque(p.rgb);
    if (!colors.includes(hex)) colors.push(hex);
    return true;
  };
  for (const chunk of text.split(/[\n;]/)) {
    // una riga è una serie di funzioni (lette intere) e di parole separate da spazi o virgole
    for (const token of chunk.match(/[a-z]+\([^)]*\)|[^\s,]+/gi) ?? []) {
      if (!add(token)) invalid.push(token.slice(0, 40));
    }
  }
  return { colors: colors.slice(0, MAX_PALETTE), invalid: invalid.slice(0, 10), truncated: colors.length > MAX_PALETTE };
}

/** Distanza percettiva fra due colori: distanza euclidea in OKLab, moltiplicata per 100. */
export function distance(a: Rgb, b: Rgb): number {
  const x = rgbToOklab(a);
  const y = rgbToOklab(b);
  return 100 * Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
}

/** Due colori ben distinti a vista normale (almeno DISTINCT) si confondono se la simulazione li avvicina sotto CONFUSED. */
export const DISTINCT = 10;
export const CONFUSED = 7;

export interface Confusion {
  a: string;
  b: string;
  type: CvdType;
  before: number;
  after: number;
}

const rgbOf = (hex: string): Rgb => parseColor(hex)!.rgb;

export function simulateHex(hex: string, type: CvdType): string {
  return toHexOpaque(simulateColor(rgbOf(hex), type));
}

export function findConfusions(colors: readonly string[]): Confusion[] {
  const out: Confusion[] = [];
  for (const type of CVD_TYPES) {
    const seen = colors.map((c) => simulateColor(rgbOf(c), type));
    for (let i = 0; i < colors.length; i++) {
      for (let j = i + 1; j < colors.length; j++) {
        const before = distance(rgbOf(colors[i]!), rgbOf(colors[j]!));
        if (before < DISTINCT) continue;
        const after = distance(seen[i]!, seen[j]!);
        if (after < CONFUSED) out.push({ a: colors[i]!, b: colors[j]!, type, before, after });
      }
    }
  }
  return out;
}

/** Misure ridotte perché il lato lungo non superi `max`. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Nome del PNG scaricato: nome di partenza senza estensione + suffisso del tipo. */
export function outputName(source: string, suffix: string): string {
  const base = source.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 80);
  return `${base || 'image'}-${suffix}.png`;
}
