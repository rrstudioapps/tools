// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  MAX_SIDE,
  PRESETS,
  type ResizerSettings,
  clampInt,
  computePlan,
  exceedsLimits,
  formatDims,
  usesFit,
  validateSettings,
} from './image-resizer';

const S = (p: Partial<ResizerSettings>): ResizerSettings => ({ ...DEFAULT_SETTINGS, ...p });

describe('computePlan: pixel con proporzioni', () => {
  it('solo larghezza', () => {
    const p = computePlan(4000, 3000, S({ width: 1000, height: 0 }))!;
    expect([p.width, p.height]).toEqual([1000, 750]);
  });
  it('solo altezza', () => {
    const p = computePlan(4000, 3000, S({ width: 0, height: 600 }))!;
    expect([p.width, p.height]).toEqual([800, 600]);
  });
  it('entrambi: vince il limite più stretto', () => {
    const p = computePlan(4000, 3000, S({ width: 1000, height: 300 }))!;
    expect([p.width, p.height]).toEqual([400, 300]);
  });
  it('non ingrandisce se non richiesto', () => {
    const p = computePlan(800, 600, S({ width: 2000, height: 0 }))!;
    expect([p.width, p.height]).toEqual([800, 600]);
  });
  it('ingrandisce con upscale', () => {
    const p = computePlan(800, 600, S({ width: 1600, height: 0, upscale: true }))!;
    expect([p.width, p.height]).toEqual([1600, 1200]);
  });
  it('arrotonda e non scende mai sotto 1 pixel', () => {
    expect(computePlan(1001, 501, S({ width: 500, height: 0 }))).toMatchObject({ width: 500, height: 250 });
    const p = computePlan(10000, 10, S({ width: 5, height: 0 }))!;
    expect([p.width, p.height]).toEqual([5, 1]);
  });
});

describe('computePlan: percentuale', () => {
  it('riduce', () => {
    const p = computePlan(1001, 501, S({ mode: 'percent', percent: 50 }))!;
    expect([p.width, p.height]).toEqual([501, 251]);
  });
  it('ingrandisce fino al 400%', () => {
    const p = computePlan(100, 50, S({ mode: 'percent', percent: 400 }))!;
    expect([p.width, p.height]).toEqual([400, 200]);
  });
  it('rifiuta percentuali fuori intervallo', () => {
    expect(computePlan(100, 50, S({ mode: 'percent', percent: 0 }))).toBeNull();
    expect(computePlan(100, 50, S({ mode: 'percent', percent: 401 }))).toBeNull();
    expect(validateSettings(S({ mode: 'percent', percent: NaN }))).toBe('percent');
  });
});

describe('computePlan: riquadro esatto', () => {
  const box = (fit: ResizerSettings['fit']) => S({ width: 1000, height: 1000, keepRatio: false, fit });
  it('deforma', () => {
    expect(computePlan(4000, 3000, box('stretch'))).toEqual({ width: 1000, height: 1000, dx: 0, dy: 0, dw: 1000, dh: 1000, pad: false });
  });
  it('riempie tagliando e centra', () => {
    const p = computePlan(4000, 3000, box('cover'))!;
    expect(p).toMatchObject({ width: 1000, height: 1000, dw: 1333, dh: 1000, dx: -166, dy: 0, pad: false });
    expect(p.dx + p.dw).toBeGreaterThanOrEqual(1000);
  });
  it('contiene con bordi', () => {
    const p = computePlan(4000, 3000, box('contain'))!;
    expect(p).toMatchObject({ width: 1000, height: 1000, dw: 1000, dh: 750, dx: 0, dy: 125, pad: true });
  });
  it('contenere un riquadro con le stesse proporzioni non ha bordi', () => {
    expect(computePlan(2000, 1000, S({ width: 400, height: 200, keepRatio: false, fit: 'contain' }))!.pad).toBe(false);
  });
  it('un lato libero resta quello originale', () => {
    const p = computePlan(800, 600, S({ width: 400, height: 0, keepRatio: false, fit: 'stretch' }))!;
    expect([p.width, p.height]).toEqual([400, 600]);
  });
  it('ingrandisce comunque il riquadro esatto', () => {
    const p = computePlan(100, 100, box('cover'))!;
    expect([p.width, p.height, p.dw, p.dh]).toEqual([1000, 1000, 1000, 1000]);
  });
});

describe('preset', () => {
  it('ogni preset ha dimensioni valide e id unico', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const p of PRESETS) expect(p.width).toBeGreaterThan(0);
  });
  it('riquadro social con fit', () => {
    const p = computePlan(4000, 3000, S({ mode: 'preset', preset: 'og', fit: 'cover' }))!;
    expect([p.width, p.height]).toEqual([1200, 630]);
  });
  it('miniatura 150: lato lungo massimo', () => {
    const p = computePlan(4000, 3000, S({ mode: 'preset', preset: 'thumb150' }))!;
    expect([p.width, p.height]).toEqual([150, 113]);
    const v = computePlan(3000, 4000, S({ mode: 'preset', preset: 'thumb150' }))!;
    expect([v.width, v.height]).toEqual([113, 150]);
  });
  it('lato lungo massimo non ingrandisce, salvo upscale', () => {
    expect(computePlan(400, 300, S({ mode: 'preset', preset: 'max800' }))).toMatchObject({ width: 400, height: 300 });
    expect(computePlan(400, 300, S({ mode: 'preset', preset: 'max800', upscale: true }))).toMatchObject({ width: 800, height: 600 });
  });
  it('preset sconosciuto non è valido', () => {
    expect(validateSettings(S({ mode: 'preset', preset: 'zzz' }))).toBe('size');
  });
});

describe('validazione e limiti', () => {
  it('serve almeno un lato', () => {
    expect(validateSettings(S({ width: 0, height: 0 }))).toBe('size');
    expect(computePlan(100, 100, S({ width: 0, height: 0 }))).toBeNull();
  });
  it('rifiuta valori negativi, decimali o oltre il massimo', () => {
    expect(validateSettings(S({ width: -5 }))).toBe('size');
    expect(validateSettings(S({ width: 10.5 }))).toBe('size');
    expect(validateSettings(S({ width: MAX_SIDE + 1 }))).toBe('size');
    expect(validateSettings(S({ width: MAX_SIDE }))).toBeNull();
  });
  it('immagine di partenza vuota', () => {
    expect(computePlan(0, 10, S({}))).toBeNull();
  });
  it('exceedsLimits controlla lato e area', () => {
    expect(exceedsLimits({ width: 20000, height: 10, dx: 0, dy: 0, dw: 1, dh: 1, pad: false })).toBe(true);
    expect(exceedsLimits({ width: 10000, height: 10000, dx: 0, dy: 0, dw: 1, dh: 1, pad: false })).toBe(true);
    expect(exceedsLimits({ width: 8000, height: 8000, dx: 0, dy: 0, dw: 1, dh: 1, pad: false })).toBe(false);
  });
  it('usesFit', () => {
    expect(usesFit(S({ keepRatio: true }))).toBe(false);
    expect(usesFit(S({ keepRatio: false }))).toBe(true);
    expect(usesFit(S({ mode: 'preset', preset: 'og' }))).toBe(true);
    expect(usesFit(S({ mode: 'preset', preset: 'thumb150' }))).toBe(false);
    expect(usesFit(S({ mode: 'percent' }))).toBe(false);
  });
  it('clampInt e formatDims', () => {
    expect(clampInt(NaN, 1, 10)).toBe(1);
    expect(clampInt(99, 1, 10)).toBe(10);
    expect(clampInt(2.6, 1, 10)).toBe(3);
    expect(formatDims(1920, 1080)).toBe('1920×1080');
  });
});
