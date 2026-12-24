// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isHexColor } from '../image-redact/image-redact';

export { isHexColor };

export const FONTS = ['impact', 'sans', 'serif', 'mono', 'rounded', 'hand'] as const;
export type FontId = (typeof FONTS)[number];
/** Solo font di sistema: ogni pila finisce con una famiglia generica, quindi qualcosa si vede sempre. */
export const FONT_STACKS: Record<FontId, string> = {
  impact: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Roboto Condensed", sans-serif',
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", "Noto Serif", serif',
  mono: 'ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace',
  rounded: 'ui-rounded, "Arial Rounded MT Bold", "Varela Round", system-ui, sans-serif',
  hand: '"Comic Sans MS", "Segoe Print", "Bradley Hand", cursive',
};

export const ALIGNS = ['left', 'center', 'right'] as const;
export type Align = (typeof ALIGNS)[number];
/** Punto del blocco a cui si riferisce `y`: bordo alto, centro o bordo basso. */
export type Anchor = 'top' | 'middle' | 'bottom';
export const OUT_FORMATS = ['png', 'jpeg', 'webp'] as const;
export type OutFormat = (typeof OUT_FORMATS)[number];
export const MIME: Record<OutFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };

export const MAX_LAYERS = 20;
export const MAX_TEXT = 500;
export const MAX_PIXELS = 40_000_000;
export const LINE_HEIGHT = 1.2;

export const LIMITS = {
  /** Altezza dei caratteri in % del lato corto dell'immagine. */
  size: { min: 1, max: 40 },
  /** Spessore del contorno in % dell'altezza dei caratteri. */
  outline: { min: 0, max: 20 },
  boxOpacity: { min: 0, max: 100 },
  /** Larghezza massima del blocco in % della larghezza dell'immagine (oltre si va a capo). */
  width: { min: 10, max: 100 },
} as const;
export type NumericKey = keyof typeof LIMITS;

export interface TextStyle {
  font: FontId;
  size: number;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  align: Align;
  color: string;
  outline: number;
  outlineColor: string;
  box: boolean;
  boxColor: string;
  boxOpacity: number;
  width: number;
}

export interface Layer extends TextStyle {
  id: number;
  text: string;
  /** Centro orizzontale e posizione verticale, in frazioni 0..1 dell'immagine. */
  x: number;
  y: number;
  anchor: Anchor;
}

export const DEFAULT_STYLE: TextStyle = {
  font: 'sans',
  size: 8,
  bold: true,
  italic: false,
  uppercase: false,
  align: 'center',
  color: '#ffffff',
  outline: 8,
  outlineColor: '#000000',
  box: false,
  boxColor: '#000000',
  boxOpacity: 60,
  width: 90,
};

export const MEME_STYLE: TextStyle = { ...DEFAULT_STYLE, font: 'impact', size: 12, bold: false, uppercase: true, outline: 12, width: 96 };

export function clampNumber(value: number, key: NumericKey): number {
  const { min, max } = LIMITS[key];
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
}

export function clampUnit(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
}

/** Solo le proprietà di stile di un testo (senza contenuto e posizione). */
export function pickStyle(s: TextStyle): TextStyle {
  const { font, size, bold, italic, uppercase, align, color, outline, outlineColor, box, boxColor, boxOpacity, width } = s;
  return { font, size, bold, italic, uppercase, align, color, outline, outlineColor, box, boxColor, boxOpacity, width };
}

export function newLayer(id: number, text: string, style: TextStyle, pos: { x?: number; y?: number; anchor?: Anchor } = {}): Layer {
  return { ...pickStyle(style), id, text: text.slice(0, MAX_TEXT), x: pos.x ?? 0.5, y: pos.y ?? 0.5, anchor: pos.anchor ?? 'middle' };
}

/** Coppia di testi in stile meme, ancorati in alto e in basso: le righe in più crescono verso il centro. */
export function memeLayers(ids: [number, number], top: string, bottom: string): [Layer, Layer] {
  return [newLayer(ids[0], top, MEME_STYLE, { y: 0.03, anchor: 'top' }), newLayer(ids[1], bottom, MEME_STYLE, { y: 0.97, anchor: 'bottom' })];
}

export function fontSizePx(size: number, w: number, h: number): number {
  return Math.max(1, Math.round((Math.min(w, h) * size) / 100));
}

export function fontString(style: TextStyle, px: number): string {
  return `${style.italic ? 'italic ' : ''}${style.bold ? 'bold ' : ''}${px}px ${FONT_STACKS[style.font]}`;
}

function graphemes(text: string): string[] {
  return typeof Intl.Segmenter === 'function' ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment) : Array.from(text);
}

/** A capo per parole entro `maxWidth`; una parola troppo lunga viene spezzata. Gli a capo scritti restano. */
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    for (const word of paragraph.split(/[ \t]+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (measure(joined) <= maxWidth) {
        line = joined;
        continue;
      }
      if (line) out.push(line);
      if (measure(word) <= maxWidth) {
        line = word;
        continue;
      }
      line = '';
      for (const g of graphemes(word)) {
        if (line && measure(line + g) > maxWidth) {
          out.push(line);
          line = g;
        } else line += g;
      }
    }
    out.push(line);
  }
  return out;
}

export interface Layout {
  px: number;
  font: string;
  /** Righe con il margine sinistro e il centro verticale, in pixel dell'immagine. */
  lines: { text: string; x: number; y: number }[];
  /** Riquadro del blocco (margine interno compreso). */
  box: { x: number; y: number; w: number; h: number };
}

export function layoutLayer(layer: Layer, w: number, h: number, measure: (s: string, font: string) => number): Layout {
  const px = fontSizePx(layer.size, w, h);
  const font = fontString(layer, px);
  const width = (s: string) => measure(s, font);
  const text = layer.uppercase ? layer.text.toUpperCase() : layer.text;
  const lines = wrapLines(text, (w * layer.width) / 100, width);
  const widths = lines.map(width);
  const textW = Math.max(px / 2, ...widths);
  const textH = lines.length * px * LINE_HEIGHT;
  const pad = px * 0.25;
  const boxW = textW + pad * 2;
  const boxH = textH + pad * 2;
  const boxX = layer.x * w - boxW / 2;
  const boxY = layer.y * h - (layer.anchor === 'top' ? 0 : layer.anchor === 'bottom' ? boxH : boxH / 2);
  const shift = layer.align === 'left' ? 0 : layer.align === 'right' ? 1 : 0.5;
  return {
    px,
    font,
    lines: lines.map((t, i) => ({ text: t, x: boxX + pad + (textW - widths[i]) * shift, y: boxY + pad + px * LINE_HEIGHT * (i + 0.5) })),
    box: { x: boxX, y: boxY, w: boxW, h: boxH },
  };
}

export function drawLayer(ctx: CanvasRenderingContext2D, layer: Layer, layout: Layout): void {
  if (layer.text.trim() === '') return;
  ctx.save();
  if (layer.box) {
    ctx.globalAlpha = layer.boxOpacity / 100;
    ctx.fillStyle = layer.boxColor;
    ctx.fillRect(layout.box.x, layout.box.y, layout.box.w, layout.box.h);
    ctx.globalAlpha = 1;
  }
  ctx.font = layout.font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = layer.outlineColor;
  // il tratto è centrato sul bordo della lettera e il riempimento ne copre la metà interna
  ctx.lineWidth = (layout.px * layer.outline * 2) / 100;
  ctx.fillStyle = layer.color;
  for (const line of layout.lines) {
    if (layer.outline > 0) ctx.strokeText(line.text, line.x, line.y);
    ctx.fillText(line.text, line.x, line.y);
  }
  ctx.restore();
}

/** Riquadro in percentuale dell'immagine, per i comandi sovrapposti all'anteprima. */
export function boxToPercent(box: Layout['box'], w: number, h: number): Record<string, string> {
  return { left: `${(box.x / w) * 100}%`, top: `${(box.y / h) * 100}%`, width: `${(box.w / w) * 100}%`, height: `${(box.h / h) * 100}%` };
}

/** Sposta di (dx, dy) frazioni dell'immagine restando dentro i bordi. */
export function moveBy(layer: Layer, dx: number, dy: number): { x: number; y: number } {
  return { x: clampUnit(layer.x + dx), y: clampUnit(layer.y + dy) };
}

/** Passo da tastiera per le frecce (frazione dell'immagine), o null per gli altri tasti. */
export function arrowStep(key: string, big: boolean): [number, number] | null {
  const s = big ? 0.05 : 0.005;
  if (key === 'ArrowLeft') return [-s, 0];
  if (key === 'ArrowRight') return [s, 0];
  if (key === 'ArrowUp') return [0, -s];
  if (key === 'ArrowDown') return [0, s];
  return null;
}

export function outputName(source: string, suffix: string, format: OutFormat): string {
  const base = source.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'image';
  return `${base}-${suffix}.${format === 'jpeg' ? 'jpg' : format}`;
}
