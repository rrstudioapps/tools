// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { contrastRatio } from '../color-contrast-checker/color';
import { cssVarName, hslToRgb, oklchToRgb, parseColor, rgbToHsl, rgbToOklch, toHexOpaque } from '../color-converter/color-convert';

/**
 * Palette da un colore base. Lo spazio colore si sceglie:
 * - `oklch` (predefinito): luminosità percepita uniforme, quindi le scale hanno gradini regolari e le armonie colori di
 *   pari "peso"; i colori fuori dal gamut sRGB vengono riportati dentro riducendo la croma.
 * - `hsl`: la ruota classica dei designer (il complementare del rosso è il ciano), calcolata direttamente sui canali sRGB.
 * La conversione dei colori e le funzioni di lettura arrivano dallo strumento "convertitore di colori"; il contrasto da
 * quello del "verificatore di contrasto".
 */

export type Space = 'oklch' | 'hsl';
export type HarmonyKey = 'complementary' | 'analogous' | 'triadic' | 'tetradic' | 'monochromatic';
export const HARMONY_KEYS: readonly HarmonyKey[] = ['complementary', 'analogous', 'triadic', 'tetradic', 'monochromatic'];

interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Swatch {
  /** Etichetta: 50…900 per la scala, gradi di rotazione per le armonie. */
  name: string;
  hex: string;
  /** Vero per il campione che coincide con il colore di partenza. */
  base?: boolean;
}

/** Legge un colore (HEX con o senza #, nomi CSS, rgb(), hsl(), oklch()…) ignorando la trasparenza. */
export function readColor(input: string): Rgb | null {
  const t = input.trim();
  const p = parseColor(/^[0-9a-f]{3,8}$/i.test(t) ? '#' + t : t);
  if (!p || p.rgb.a === 0) return null;
  return { r: p.rgb.r, g: p.rgb.g, b: p.rgb.b };
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const mod360 = (h: number): number => ((h % 360) + 360) % 360;

const hexOf = (c: Rgb): string => toHexOpaque({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) });
const fromHsl = (h: number, s: number, l: number): Rgb => {
  const [r, g, b] = hslToRgb(h, s, l);
  return { r, g, b };
};

// ---------------- scala 50-900 ----------------

export const SCALE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
const BASE_INDEX = SCALE_STEPS.indexOf(500);

/** Estremi della scala: il 50 tende a un quasi bianco, il 900 a un quasi nero (se il colore base non è già oltre). */
const OKLCH_LIGHT = 0.975;
const OKLCH_DARK = 0.24;
const HSL_LIGHT = 97;
const HSL_DARK = 14;
/** Quanta croma (saturazione) resta agli estremi: poca verso il bianco, più della metà verso il nero. */
const CHROMA_LIGHT = 0.12;
const CHROMA_DARK = 0.55;

/**
 * Scala di sfumature 50-900 con il colore base fissato al 500. Verso il chiaro si interpola linearmente luminosità e croma
 * (o saturazione) dal colore base a un quasi bianco, verso lo scuro a un quasi nero; la tinta resta quella di partenza.
 */
export function colorScale(base: Rgb, space: Space = 'oklch'): Swatch[] {
  const o = rgbToOklch(base);
  const h = rgbToHsl(base);
  return SCALE_STEPS.map((step, i) => {
    if (i === BASE_INDEX) return { name: String(step), hex: hexOf(base), base: true };
    const toLight = i < BASE_INDEX;
    const t = toLight ? (BASE_INDEX - i) / BASE_INDEX : (i - BASE_INDEX) / (SCALE_STEPS.length - 1 - BASE_INDEX);
    if (space === 'hsl') {
      const end = toLight ? Math.max(HSL_LIGHT, h.l) : Math.min(HSL_DARK, h.l);
      const sat = lerp(h.s, h.s * (toLight ? CHROMA_LIGHT * 4 : CHROMA_DARK + 0.3), t);
      return { name: String(step), hex: hexOf(fromHsl(h.h, clamp(sat, 0, h.s), lerp(h.l, end, t))) };
    }
    const end = toLight ? Math.max(OKLCH_LIGHT, o.l) : Math.min(OKLCH_DARK, o.l);
    const chroma = lerp(o.c, o.c * (toLight ? CHROMA_LIGHT : CHROMA_DARK), t);
    return { name: String(step), hex: hexOf(oklchToRgb({ l: lerp(o.l, end, t), c: chroma, h: o.h }).rgb) };
  });
}

// ---------------- armonie ----------------

/** Gradi di rotazione della tinta per ogni armonia, escluso il colore di partenza. */
export const HARMONY_OFFSETS: Record<Exclude<HarmonyKey, 'monochromatic'>, readonly number[]> = {
  complementary: [180],
  analogous: [-30, 30],
  triadic: [120, 240],
  tetradic: [90, 180, 270],
};

/** Differenze di luminosità (0-1) dei campioni monocromatici rispetto al colore base. */
const MONO_STEPS = [-0.3, -0.15, 0, 0.15, 0.3] as const;

function rotated(base: Rgb, deg: number, space: Space): Rgb {
  if (space === 'hsl') {
    const h = rgbToHsl(base);
    return fromHsl(h.h + deg, h.s, h.l);
  }
  const o = rgbToOklch(base);
  return oklchToRgb({ l: o.l, c: o.c, h: mod360(o.h + deg) }).rgb;
}

function withLightness(base: Rgb, delta: number, space: Space): Rgb {
  if (space === 'hsl') {
    const h = rgbToHsl(base);
    return fromHsl(h.h, h.s, clamp(h.l + delta * 100, 4, 96));
  }
  const o = rgbToOklch(base);
  return oklchToRgb({ l: clamp(o.l + delta, 0.1, 0.97), c: o.c, h: o.h }).rgb;
}

/**
 * Colori di un'armonia. Il colore di partenza è sempre presente (`base: true`): primo, tranne nell'analoga (in mezzo)
 * e nella monocromatica (al centro, con due più scuri e due più chiari).
 */
export function harmony(base: Rgb, kind: HarmonyKey, space: Space = 'oklch'): Swatch[] {
  const self: Swatch = { name: '0°', hex: hexOf(base), base: true };
  if (kind === 'monochromatic') {
    return MONO_STEPS.map((d) =>
      d === 0 ? { ...self, name: '0' } : { name: `${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}`, hex: hexOf(withLightness(base, d, space)) },
    );
  }
  const others = HARMONY_OFFSETS[kind].map((deg) => ({ name: `${deg > 0 ? '+' : ''}${deg}°`, hex: hexOf(rotated(base, deg, space)) }));
  if (kind === 'analogous') return [others[0], self, others[1]];
  return [self, ...others];
}

// ---------------- contrasto WCAG ----------------

export type Level = 'aaa' | 'aa' | 'large' | 'fail';

export interface ContrastInfo {
  white: number;
  black: number;
  whiteLevel: Level;
  blackLevel: Level;
  /** Colore del testo con più contrasto su questo sfondo. */
  best: 'white' | 'black';
}

/** Livello WCAG 2.x per il testo normale: AAA ≥ 7, AA ≥ 4,5, solo testo grande ≥ 3. Il rapporto è quello arrotondato a 2 decimali. */
export function levelOf(ratio: number): Level {
  const r = Math.round(ratio * 100) / 100;
  return r >= 7 ? 'aaa' : r >= 4.5 ? 'aa' : r >= 3 ? 'large' : 'fail';
}

/** Contrasto del colore come sfondo con testo bianco e con testo nero. */
export function contrastOf(hex: string): ContrastInfo {
  const c = readColor(hex) ?? { r: 0, g: 0, b: 0 };
  const white = contrastRatio(c, { r: 255, g: 255, b: 255 });
  const black = contrastRatio(c, { r: 0, g: 0, b: 0 });
  return { white, black, whiteLevel: levelOf(white), blackLevel: levelOf(black), best: white >= black ? 'white' : 'black' };
}

// ---------------- esportazione ----------------

export type ExportFormat = 'css' | 'json' | 'tailwind' | 'tailwind4';
export const EXPORT_FORMATS: readonly ExportFormat[] = ['css', 'json', 'tailwind', 'tailwind4'];

export interface PaletteSet {
  scale: Swatch[];
  harmonies: Record<HarmonyKey, Swatch[]>;
}

export function buildPalette(base: Rgb, space: Space): PaletteSet {
  return {
    scale: colorScale(base, space),
    harmonies: Object.fromEntries(HARMONY_KEYS.map((k) => [k, harmony(base, k, space)])) as Record<HarmonyKey, Swatch[]>,
  };
}

/** Colori delle armonie da esportare (senza il colore base, già nella scala): nome `<armonia>-<n>`. */
function harmonyEntries(set: PaletteSet): [string, string][] {
  const out: [string, string][] = [];
  for (const k of HARMONY_KEYS) {
    let n = 0;
    for (const s of set.harmonies[k]) if (!s.base) out.push([`${k}-${++n}`, s.hex]);
  }
  return out;
}

/** Esporta scala e armonie con il nome dato (sanificato come nome di variabile CSS). */
export function exportPalette(set: PaletteSet, name: string, format: ExportFormat): string {
  const n = cssVarName(name);
  const scale = set.scale.map((s): [string, string] => [s.name, s.hex]);
  const extra = harmonyEntries(set);
  switch (format) {
    case 'css':
      return `:root {\n${[...scale.map(([k, v]) => `  --${n}-${k}: ${v};`), ...extra.map(([k, v]) => `  --${n}-${k}: ${v};`)].join('\n')}\n}`;
    case 'tailwind4':
      return `@theme {\n${[...scale, ...extra].map(([k, v]) => `  --color-${n}-${k}: ${v};`).join('\n')}\n}`;
    case 'json': {
      const harmonies: Record<string, string[]> = {};
      for (const k of HARMONY_KEYS) harmonies[k] = set.harmonies[k].map((s) => s.hex);
      return JSON.stringify({ [n]: Object.fromEntries(scale), harmonies }, null, 2);
    }
    case 'tailwind': {
      const lines = [
        `        ${/^[a-z_$][\w$]*$/i.test(n) ? n : `'${n}'`}: {`,
        ...scale.map(([k, v]) => `          ${k}: '${v}',`),
        '        },',
        ...extra.map(([k, v]) => `        '${n}-${k}': '${v}',`),
      ];
      return `/** @type {import('tailwindcss').Config} */\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n${lines.join('\n')}\n      },\n    },\n  },\n};`;
    }
  }
}
