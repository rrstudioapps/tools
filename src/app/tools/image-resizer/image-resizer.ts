// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { OutputFormat } from '../image-compressor/image-compressor';

export type ResizeMode = 'pixels' | 'percent' | 'preset';
/** Come riempire un riquadro di dimensioni esatte: deformare, riempire tagliando, contenere con bordi. */
export type FitMode = 'stretch' | 'cover' | 'contain';

export interface ResizePreset {
  id: string;
  width: number;
  /** Per i preset "max" è uguale a width e indica il lato lungo massimo. */
  height: number;
  /** "box" = riquadro esatto (vale il `fit`); "max" = lato lungo massimo, proporzioni mantenute. */
  kind: 'box' | 'max';
}

export const PRESETS: readonly ResizePreset[] = [
  { id: 'square1080', width: 1080, height: 1080, kind: 'box' },
  { id: 'post45', width: 1080, height: 1350, kind: 'box' },
  { id: 'story', width: 1080, height: 1920, kind: 'box' },
  { id: 'og', width: 1200, height: 630, kind: 'box' },
  { id: 'hd', width: 1280, height: 720, kind: 'box' },
  { id: 'fhd', width: 1920, height: 1080, kind: 'box' },
  { id: 'avatar', width: 512, height: 512, kind: 'box' },
  { id: 'thumb150', width: 150, height: 150, kind: 'max' },
  { id: 'max800', width: 800, height: 800, kind: 'max' },
  { id: 'max2048', width: 2048, height: 2048, kind: 'max' },
];
export const PRESET_IDS = PRESETS.map((p) => p.id);

export interface ResizerSettings {
  mode: ResizeMode;
  /** Pixel; 0 = lasciato libero. */
  width: number;
  height: number;
  /** Con true larghezza e altezza sono un limite e le proporzioni restano quelle dell'immagine. */
  keepRatio: boolean;
  fit: FitMode;
  percent: number;
  preset: string;
  /** Consente di ingrandire quando si ridimensiona entro un limite (pixel con proporzioni, preset "max"). */
  upscale: boolean;
  format: OutputFormat;
  quality: number;
  /** Colore (#rrggbb) per i bordi del "contenere" e per la trasparenza in uscita JPEG. */
  background: string;
}

export const DEFAULT_SETTINGS: ResizerSettings = {
  mode: 'pixels',
  width: 1280,
  height: 0,
  keepRatio: true,
  fit: 'cover',
  percent: 50,
  preset: 'square1080',
  upscale: false,
  format: 'original',
  quality: 85,
  background: '#ffffff',
};

export const MAX_SIDE = 16384;
/** Tetto sull'area di uscita: oltre si rischia di esaurire la memoria del browser. */
export const MAX_AREA = 64_000_000;
export const MIN_PERCENT = 1;
export const MAX_PERCENT = 400;

export type SettingsError = 'size' | 'percent';

/** Il riquadro è esatto (e quindi vale il `fit`) per i preset "box" e per i pixel senza proporzioni bloccate. */
export function usesFit(s: ResizerSettings): boolean {
  if (s.mode === 'preset') return presetById(s.preset)?.kind === 'box';
  return s.mode === 'pixels' && !s.keepRatio;
}

export function presetById(id: string): ResizePreset | undefined {
  return PRESETS.find((p) => p.id === id);
}

export function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Controlla le impostazioni: restituisce il tipo di errore o null. */
export function validateSettings(s: ResizerSettings): SettingsError | null {
  if (s.mode === 'percent') {
    return Number.isFinite(s.percent) && s.percent >= MIN_PERCENT && s.percent <= MAX_PERCENT ? null : 'percent';
  }
  if (s.mode === 'preset') return presetById(s.preset) ? null : 'size';
  const ok = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_SIDE;
  if (!ok(s.width) || !ok(s.height) || (s.width === 0 && s.height === 0)) return 'size';
  return null;
}

/** Cosa disegnare e dove: tela `width`×`height`, immagine disegnata nel rettangolo (dx, dy, dw, dh). */
export interface Plan {
  width: number;
  height: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  /** True se il riquadro ha bordi non coperti dall'immagine (da riempire con lo sfondo). */
  pad: boolean;
}

const px = (n: number): number => Math.max(1, Math.round(n));

function scalePlan(sw: number, sh: number, scale: number): Plan {
  const w = px(sw * scale);
  const h = px(sh * scale);
  return { width: w, height: h, dx: 0, dy: 0, dw: w, dh: h, pad: false };
}

function boxPlan(sw: number, sh: number, w: number, h: number, fit: FitMode): Plan {
  if (fit === 'stretch') return { width: w, height: h, dx: 0, dy: 0, dw: w, dh: h, pad: false };
  if (fit === 'cover') {
    const k = Math.max(w / sw, h / sh);
    // arrotondando per eccesso la tela resta sempre coperta
    const dw = Math.max(w, Math.round(sw * k));
    const dh = Math.max(h, Math.round(sh * k));
    return { width: w, height: h, dx: Math.round((w - dw) / 2), dy: Math.round((h - dh) / 2), dw, dh, pad: false };
  }
  const k = Math.min(w / sw, h / sh);
  const dw = Math.min(w, px(sw * k));
  const dh = Math.min(h, px(sh * k));
  return { width: w, height: h, dx: Math.round((w - dw) / 2), dy: Math.round((h - dh) / 2), dw, dh, pad: dw < w || dh < h };
}

/** Calcola le dimensioni di uscita per un'immagine di `sw`×`sh`; null se le impostazioni o l'immagine non sono valide. */
export function computePlan(sw: number, sh: number, s: ResizerSettings): Plan | null {
  if (!(sw > 0 && sh > 0) || validateSettings(s)) return null;
  if (s.mode === 'percent') return scalePlan(sw, sh, s.percent / 100);
  if (s.mode === 'preset') {
    const p = presetById(s.preset)!;
    if (p.kind === 'box') return boxPlan(sw, sh, p.width, p.height, s.fit);
    const k = p.width / Math.max(sw, sh);
    return scalePlan(sw, sh, s.upscale ? k : Math.min(1, k));
  }
  if (s.keepRatio) {
    const ks: number[] = [];
    if (s.width > 0) ks.push(s.width / sw);
    if (s.height > 0) ks.push(s.height / sh);
    const k = Math.min(...ks);
    return scalePlan(sw, sh, s.upscale ? k : Math.min(1, k));
  }
  // senza proporzioni: un lato lasciato libero resta quello dell'originale
  return boxPlan(sw, sh, s.width || sw, s.height || sh, s.fit);
}

/** True se l'uscita supera i limiti di lato o di area. */
export function exceedsLimits(plan: Plan): boolean {
  return plan.width > MAX_SIDE || plan.height > MAX_SIDE || plan.width * plan.height > MAX_AREA;
}

/** "1920×1080". */
export function formatDims(w: number, h: number): string {
  return `${w}×${h}`;
}
