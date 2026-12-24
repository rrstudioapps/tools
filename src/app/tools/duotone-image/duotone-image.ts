// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isHexColor } from '../image-redact/image-redact';

export const MODES = ['duo', 'tri'] as const;
export type Mode = (typeof MODES)[number];
export const OUT_FORMATS = ['png', 'jpeg', 'webp'] as const;
export type OutFormat = (typeof OUT_FORMATS)[number];
export const MIME: Record<OutFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

export interface DuotoneSettings {
  mode: Mode;
  /** Colore delle ombre, dei toni medi (solo tricromia) e delle luci. */
  shadow: string;
  mid: string;
  highlight: string;
  /** Posizione dei toni medi, in % della scala di grigi. */
  midpoint: number;
  brightness: number;
  contrast: number;
  /** Quanto effetto rispetto all'originale, in %. */
  intensity: number;
  invert: boolean;
}

export const LIMITS = {
  midpoint: { min: 10, max: 90 },
  brightness: { min: -100, max: 100 },
  contrast: { min: -100, max: 100 },
  intensity: { min: 0, max: 100 },
} as const;
export type NumericKey = keyof typeof LIMITS;

export const PRESETS = [
  { id: 'ink', mode: 'duo', shadow: '#0b1f4d', mid: '#7a7f99', highlight: '#f4ead2' },
  { id: 'sunset', mode: 'duo', shadow: '#2b0a4a', mid: '#c0436a', highlight: '#ffd27a' },
  { id: 'forest', mode: 'duo', shadow: '#0c2b1f', mid: '#4c8066', highlight: '#dff2c2' },
  { id: 'pop', mode: 'duo', shadow: '#2316a8', mid: '#a0479c', highlight: '#ff6f91' },
  { id: 'sepia', mode: 'duo', shadow: '#2a1a0e', mid: '#8c6a48', highlight: '#f5e6cc' },
  { id: 'neon', mode: 'tri', shadow: '#10002b', mid: '#e0218a', highlight: '#3df5ff' },
  { id: 'retro', mode: 'tri', shadow: '#1d3557', mid: '#e63946', highlight: '#f1faee' },
  { id: 'mono', mode: 'duo', shadow: '#000000', mid: '#808080', highlight: '#ffffff' },
] as const satisfies readonly { id: string; mode: Mode; shadow: string; mid: string; highlight: string }[];
export type PresetId = (typeof PRESETS)[number]['id'];

export const DEFAULT_SETTINGS: DuotoneSettings = {
  mode: 'duo',
  shadow: PRESETS[0].shadow,
  mid: PRESETS[0].mid,
  highlight: PRESETS[0].highlight,
  midpoint: 50,
  brightness: 0,
  contrast: 0,
  intensity: 100,
  invert: false,
};

export function clampSetting(key: NumericKey, value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, Math.round(n)));
}

export function hexToRgb(hex: string): [number, number, number] {
  const v = isHexColor(hex) ? parseInt(hex.slice(1), 16) : 0;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Luminanza (coefficienti Rec. 709 sui valori sRGB, come il filtro CSS grayscale). */
export function luma(r: number, g: number, b: number): number {
  return Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
}

/** Tono 0..1 dopo luminosità, contrasto e inversione. */
export function toneCurve(level: number, s: Pick<DuotoneSettings, 'brightness' | 'contrast' | 'invert'>): number {
  const c = s.contrast * 2.55;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const v = factor * (level + s.brightness * 1.275 - 128) + 128;
  const t = Math.min(255, Math.max(0, v)) / 255;
  return s.invert ? 1 - t : t;
}

/** Mappa di gradiente: per ogni livello di grigio 0..255 i tre canali del colore. */
export function buildLut(s: DuotoneSettings): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  const low = hexToRgb(s.shadow);
  const mid = hexToRgb(s.mid);
  const high = hexToRgb(s.highlight);
  const p = s.midpoint / 100;
  for (let level = 0; level < 256; level++) {
    const t = toneCurve(level, s);
    let from = low;
    let to = high;
    let k = t;
    if (s.mode === 'tri') {
      if (t <= p) {
        to = mid;
        k = t / p;
      } else {
        from = mid;
        k = (t - p) / (1 - p);
      }
    }
    for (let ch = 0; ch < 3; ch++) lut[level * 3 + ch] = from[ch] + (to[ch] - from[ch]) * k;
  }
  return lut;
}

/** Ricolora i pixel RGBA sul posto; la trasparenza resta com'è. */
export function applyDuotone(px: Uint8ClampedArray, s: DuotoneSettings): void {
  const lut = buildLut(s);
  const mix = s.intensity / 100;
  for (let i = 0; i + 3 < px.length; i += 4) {
    const j = luma(px[i], px[i + 1], px[i + 2]) * 3;
    for (let ch = 0; ch < 3; ch++) px[i + ch] = px[i + ch] + (lut[j + ch] - px[i + ch]) * mix;
  }
}

export function outputName(source: string, suffix: string, format: OutFormat): string {
  const base = source.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'image';
  return `${base}-${suffix}.${format === 'jpeg' ? 'jpg' : format}`;
}
