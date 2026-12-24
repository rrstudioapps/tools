// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { compare, layout, paintDiff, percent, shrinkMask } from './image-compare';

const rgba = (...pixels: number[][]): Uint8ClampedArray => new Uint8ClampedArray(pixels.flat());
const red = [255, 0, 0, 255];
const none = [0, 0, 0, 0];

describe('image-compare', () => {
  it('dispone le immagini di misure diverse', () => {
    const a = { width: 100, height: 50 };
    const b = { width: 60, height: 80 };
    expect(layout(a, b, 'corner')).toEqual({ width: 100, height: 80, a: { x: 0, y: 0, w: 100, h: 50 }, b: { x: 0, y: 0, w: 60, h: 80 } });
    expect(layout(a, b, 'center')).toEqual({ width: 100, height: 80, a: { x: 0, y: 15, w: 100, h: 50 }, b: { x: 20, y: 0, w: 60, h: 80 } });
    expect(layout(a, b, 'scale').b).toEqual({ x: 0, y: 0, w: 100, h: 50 });
  });

  it('applica la soglia a ogni canale', () => {
    const l = layout({ width: 3, height: 1 }, { width: 3, height: 1 }, 'corner');
    const a = rgba([10, 10, 10, 255], [10, 10, 10, 255], [10, 10, 10, 255]);
    const b = rgba([10, 10, 10, 255], [10, 20, 10, 255], [10, 10, 10, 244]);
    expect(compare(a, b, l, 0).different).toBe(2);
    expect(compare(a, b, l, 10).different).toBe(1); // 10 = soglia: uguale; 11 di alpha: diverso
    expect(compare(a, b, l, 11).different).toBe(0);
    expect(compare(a, b, l, 11).box).toBeNull();
    expect(compare(a, b, l, 0).box).toEqual({ x: 1, y: 0, w: 2, h: 1 });
  });

  it('conta come diverse le zone coperte da una sola immagine e ignora quelle vuote', () => {
    // A 2×1, B 1×2: la tela 2×2 ha un angolo senza nessuna delle due
    const l = layout({ width: 2, height: 1 }, { width: 1, height: 2 }, 'corner');
    const a = rgba(red, red, none, none);
    const b = rgba(red, none, red, none);
    const d = compare(a, b, l, 255);
    expect([d.different, d.total]).toEqual([2, 3]);
    expect(Array.from(d.mask)).toEqual([0, 1, 1, 0]);
    expect(d.box).toEqual({ x: 0, y: 0, w: 2, h: 2 });
  });

  it('non arrotonda a 0 o a 100', () => {
    expect(percent(0, 100)).toBe(0);
    expect(percent(1, 1_000_000)).toBe(0.01);
    expect(percent(999_999, 1_000_000)).toBe(99.99);
    expect(percent(5, 5)).toBe(100);
    expect(percent(1, 3)).toBe(33.33);
    expect(percent(0, 0)).toBe(0);
  });

  it('riduce la maschera senza perdere differenze isolate', () => {
    const mask = new Uint8Array(16);
    mask[15] = 1;
    expect(Array.from(shrinkMask(mask, { width: 4, height: 4 }, { width: 2, height: 2 }))).toEqual([0, 0, 0, 1]);
  });

  it('colora le differenze e schiarisce il resto', () => {
    const base = rgba([0, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 0]);
    paintDiff(base, new Uint8Array([1, 0, 0]));
    expect(Array.from(base)).toEqual([255, 0, 200, 255, 178, 178, 178, 255, 255, 255, 255, 255]);
  });
});
