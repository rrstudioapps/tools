// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  LINE_HEIGHT, MEME_STYLE, clampUnit, fontSizePx, fontString, newLayer, wrapLines,
  type Anchor, type Layer, type TextStyle,
} from '../image-add-text/image-add-text';

export const MEME_FONTS = ['impact', 'sans', 'serif', 'mono', 'hand'] as const;
export type MemeFont = (typeof MEME_FONTS)[number];
export const OUT_FORMATS = ['jpeg', 'png'] as const;
export type OutFormat = (typeof OUT_FORMATS)[number];

export const MAX_CAPTIONS = 12;
export const MAX_BAR_TEXT = 300;
export const LIMITS = {
  /** Altezza dei caratteri in % del lato corto dell'immagine. */
  size: { min: 2, max: 40 },
  barSize: { min: 2, max: 20 },
  /** Spessore del contorno in % dell'altezza dei caratteri. */
  outline: { min: 0, max: 20 },
  /** Larghezza del blocco in % dell'immagine. */
  width: { min: 10, max: 100 },
  /** Posizione in % dell'immagine. */
  position: { min: 0, max: 100 },
} as const;
export type LimitKey = keyof typeof LIMITS;

export interface MemeStyle {
  font: MemeFont;
  color: string;
  outlineColor: string;
  outline: number;
  uppercase: boolean;
}

export const DEFAULT_STYLE: MemeStyle = { font: 'impact', color: '#ffffff', outlineColor: '#000000', outline: 12, uppercase: true };

export interface Caption {
  id: number;
  text: string;
  /** Centro orizzontale e posizione verticale, in frazioni 0..1 dell'immagine. */
  x: number;
  y: number;
  anchor: Anchor;
  size: number;
  width: number;
}

export type CaptionSlot = 'top' | 'bottom' | 'free';

export function newCaption(id: number, slot: CaptionSlot): Caption {
  const anchor: Anchor = slot === 'free' ? 'middle' : slot;
  const y = slot === 'top' ? 0.02 : slot === 'bottom' ? 0.98 : 0.5;
  return { id, text: '', x: 0.5, y, anchor, size: slot === 'free' ? 8 : 12, width: 96 };
}

export function clampValue(value: unknown, key: LimitKey, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value.replace(',', '.')) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, Math.round(n)));
}

/** La didascalia come livello di testo, disegnabile con le funzioni di «Testo su immagine». */
export function toLayer(c: Caption, style: MemeStyle): Layer {
  const full: TextStyle = { ...MEME_STYLE, ...style, size: c.size, width: c.width };
  return { ...newLayer(c.id, c.text, full, { anchor: c.anchor }), x: clampUnit(c.x), y: clampUnit(c.y) };
}

export interface Bar {
  /** Altezza della fascia bianca da aggiungere sopra, in pixel. */
  height: number;
  font: string;
  lines: { text: string; x: number; y: number }[];
}

/** Fascia bianca sopra la foto con testo scuro centrato; senza testo non c'è fascia. */
export function layoutBar(text: string, size: number, w: number, h: number, measure: (s: string, font: string) => number): Bar {
  const px = fontSizePx(size, w, h);
  const font = fontString({ ...MEME_STYLE, font: 'sans', bold: true }, px);
  if (text.trim() === '') return { height: 0, font, lines: [] };
  const width = (s: string) => measure(s, font);
  const lines = wrapLines(text.trim(), w * 0.94, width);
  const pad = px * 0.5;
  return {
    height: Math.round(lines.length * px * LINE_HEIGHT + pad * 2),
    font,
    lines: lines.map((t, i) => ({ text: t, x: (w - width(t)) / 2, y: pad + px * LINE_HEIGHT * (i + 0.5) })),
  };
}

/** Riquadro di un testo in percentuale dell'uscita, che comprende la fascia sopra l'immagine. */
export function overlayStyle(box: { x: number; y: number; w: number; h: number }, w: number, h: number, bar: number): Record<string, string> {
  const total = h + bar;
  return { left: `${(box.x / w) * 100}%`, top: `${((box.y + bar) / total) * 100}%`, width: `${(box.w / w) * 100}%`, height: `${(box.h / total) * 100}%` };
}
