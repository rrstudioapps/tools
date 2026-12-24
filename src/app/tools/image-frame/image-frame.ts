// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Geometria della cornice (logica pura). Le misure sono percentuali del lato corto dell'immagine,
// così l'anteprima ridotta e il file a piena risoluzione sono identici in proporzione.

export type Shape = 'rect' | 'circle';
export type Background = 'none' | 'color' | 'gradient';
export type NumberKey = 'padding' | 'radius' | 'border' | 'shadow' | 'angle';
export type ColorKey = 'color' | 'color2' | 'borderColor';

export interface FrameSettings {
  shape: Shape;
  background: Background;
  padding: number;
  radius: number;
  border: number;
  shadow: number;
  angle: number;
  color: string;
  color2: string;
  borderColor: string;
}

export const SHAPES: readonly Shape[] = ['rect', 'circle'];
export const BACKGROUNDS: readonly Background[] = ['none', 'color', 'gradient'];
export const LIMITS: Record<NumberKey, { min: number; max: number }> = {
  padding: { min: 0, max: 30 },
  radius: { min: 0, max: 50 },
  border: { min: 0, max: 10 },
  shadow: { min: 0, max: 100 },
  angle: { min: 0, max: 360 },
};
export const DEFAULT_SETTINGS: FrameSettings = {
  shape: 'rect',
  background: 'gradient',
  padding: 8,
  radius: 3,
  border: 0,
  shadow: 50,
  angle: 135,
  color: '#6366f1',
  color2: '#ec4899',
  borderColor: '#ffffff',
};

/** Sfumature pronte. */
export const PRESETS: readonly { id: string; color: string; color2: string }[] = [
  { id: 'violet', color: '#6366f1', color2: '#ec4899' },
  { id: 'ocean', color: '#0ea5e9', color2: '#2563eb' },
  { id: 'forest', color: '#84cc16', color2: '#0f766e' },
  { id: 'sunset', color: '#f59e0b', color2: '#dc2626' },
  { id: 'slate', color: '#cbd5e1', color2: '#475569' },
];

export const MAX_PIXELS = 40_000_000;

export const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

export function clampNumber(key: NumberKey, value: unknown, fallback = DEFAULT_SETTINGS[key]): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, Math.round(n)));
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameLayout {
  width: number;
  height: number;
  /** Parte dell'immagine usata (per il cerchio, il quadrato centrale). */
  source: Rect;
  /** Immagine con il bordo, nel file finale. */
  card: Rect;
  /** Immagine senza bordo, nel file finale. */
  image: Rect;
  /** Raggio degli angoli esterni e interni. */
  radius: number;
  innerRadius: number;
  shadowBlur: number;
  shadowOffset: number;
}

export function frameLayout(imageW: number, imageH: number, s: FrameSettings): FrameLayout {
  const short = Math.min(imageW, imageH);
  const circle = s.shape === 'circle';
  const source: Rect = circle ? { x: Math.floor((imageW - short) / 2), y: Math.floor((imageH - short) / 2), w: short, h: short } : { x: 0, y: 0, w: imageW, h: imageH };
  const border = Math.round((short * s.border) / 100);
  const cardW = source.w + border * 2;
  const cardH = source.h + border * 2;
  const shadowBlur = Math.round((short * 0.08 * s.shadow) / 100);
  const shadowOffset = Math.round(shadowBlur * 0.4);
  // il margine non scende mai sotto l'ingombro dell'ombra, che altrimenti sarebbe tagliata
  const margin = Math.max(Math.round((short * s.padding) / 100), shadowBlur + shadowOffset);
  const radius = circle ? Math.min(cardW, cardH) / 2 : Math.min(Math.round((short * s.radius) / 100) + (s.radius > 0 ? border : 0), Math.min(cardW, cardH) / 2);
  return {
    width: cardW + margin * 2,
    height: cardH + margin * 2,
    source,
    card: { x: margin, y: margin, w: cardW, h: cardH },
    image: { x: margin + border, y: margin + border, w: source.w, h: source.h },
    radius,
    innerRadius: Math.max(0, radius - border),
    shadowBlur,
    shadowOffset,
  };
}

/** Estremi di una sfumatura lineare con la stessa convenzione di CSS (0° verso l'alto, 90° verso destra). */
export function gradientLine(angle: number, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return { x0: w / 2 - dx * half, y0: h / 2 - dy * half, x1: w / 2 + dx * half, y1: h / 2 + dy * half };
}

/** Nome del file in uscita: nome originale senza estensione, suffisso e nuova estensione. */
export function outputName(name: string, suffix: string, mime: string): string {
  const base = name.replace(/\.[^./\\]*$/, '') || 'image';
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
  return `${base}-${suffix}.${ext}`;
}
