// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { validateState } from '../../shared/share-state';
import {
  LAYOUT_IDS,
  availableLayouts,
  canvasSize,
  clampInt,
  computeCells,
  cornerRadius,
  effectiveLayout,
  extensionFor,
  gridColumns,
  isHexColor,
  moveItem,
  placePhoto,
  type Rect,
} from './photo-collage';
import { SHARE_SCHEMA } from './photo-collage.share';

const inside = (r: Rect, w: number, h: number): boolean => r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= w + 1e-9 && r.y + r.h <= h + 1e-9 && r.w > 0 && r.h > 0;
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;

describe('layout disponibili', () => {
  it('con 2 foto niente layout «principale + altre»', () => {
    expect(availableLayouts(2)).toEqual(['grid', 'rows', 'cols']);
    expect(availableLayouts(3)).toEqual([...LAYOUT_IDS]);
  });
  it('un layout non valido ricade sulla griglia', () => {
    expect(effectiveLayout('main-left', 2)).toBe('grid');
    expect(effectiveLayout('rows', 5)).toBe('rows');
  });
  it('colonne della griglia', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 9].map(gridColumns)).toEqual([1, 2, 2, 2, 3, 3, 3, 3]);
  });
});

describe('celle', () => {
  it('griglia 2x2 con spaziatura', () => {
    const c = computeCells('grid', 4, 1000, 1000, 20);
    expect(c).toHaveLength(4);
    expect(c[0]).toEqual({ x: 20, y: 20, w: 470, h: 470 });
    expect(c[3]).toEqual({ x: 510, y: 510, w: 470, h: 470 });
  });
  it('griglia 3x3 e ultima riga più corta', () => {
    expect(computeCells('grid', 9, 900, 900, 0)).toHaveLength(9);
    const c = computeCells('grid', 5, 900, 600, 0);
    // 3 colonne: riga 1 con 3 celle, riga 2 con 2 celle che si dividono la larghezza
    expect(c[2].w).toBeCloseTo(300);
    expect(c[3].w).toBeCloseTo(450);
    expect(c[4].x).toBeCloseTo(450);
  });
  it('per ogni layout e numero di foto le celle stanno nella tela e non si sovrappongono', () => {
    for (const layout of LAYOUT_IDS) {
      for (let n = 1; n <= 9; n++) {
        const cells = computeCells(layout, n, 1200, 800, 30);
        expect(cells).toHaveLength(n);
        cells.forEach((r, i) => {
          expect(inside(r, 1200, 800)).toBe(true);
          cells.slice(i + 1).forEach((o) => expect(overlap(r, o)).toBe(false));
        });
      }
    }
  });
  it('principale a sinistra e principale in basso', () => {
    const l = computeCells('main-left', 3, 1000, 1000, 0);
    expect(l[0]).toEqual({ x: 0, y: 0, w: 600, h: 1000 });
    expect(l[1]).toEqual({ x: 600, y: 0, w: 400, h: 500 });
    expect(l[2]).toEqual({ x: 600, y: 500, w: 400, h: 500 });
    const t = computeCells('main-top', 3, 1000, 1000, 0);
    expect(t[0]).toEqual({ x: 0, y: 0, w: 500, h: 400 });
    expect(t[2]).toEqual({ x: 0, y: 400, w: 1000, h: 600 });
  });
  it('strisce', () => {
    const r = computeCells('rows', 3, 300, 900, 0);
    expect(r.map((c) => c.h)).toEqual([300, 300, 300]);
    const c = computeCells('cols', 2, 600, 300, 0);
    expect(c.map((x) => x.w)).toEqual([300, 300]);
  });
  it('nessuna foto: nessuna cella; una sola: tutta l\'area', () => {
    expect(computeCells('grid', 0, 100, 100, 5)).toEqual([]);
    expect(computeCells('rows', 1, 100, 100, 10)).toEqual([{ x: 10, y: 10, w: 80, h: 80 }]);
  });
  it('spaziatura enorme non produce celle negative', () => {
    for (const c of computeCells('grid', 9, 100, 100, 40)) expect(Number.isFinite(c.w) && c.w > 0 && c.h > 0).toBe(true);
  });
});

describe('adattamento', () => {
  it('riempi ritaglia la sorgente al centro', () => {
    const p = placePhoto(2000, 1000, { x: 0, y: 0, w: 100, h: 100 }, 'fill');
    expect(p).toMatchObject({ sx: 500, sy: 0, sw: 1000, sh: 1000, dx: 0, dy: 0, dw: 100, dh: 100 });
    const q = placePhoto(1000, 2000, { x: 10, y: 10, w: 100, h: 100 }, 'fill');
    expect(q).toMatchObject({ sx: 0, sy: 500, sw: 1000, sh: 1000, dw: 100, dh: 100 });
  });
  it('contieni mostra la foto intera e la centra', () => {
    const p = placePhoto(2000, 1000, { x: 0, y: 0, w: 100, h: 100 }, 'contain');
    expect(p).toMatchObject({ sx: 0, sy: 0, sw: 2000, sh: 1000, dx: 0, dy: 25, dw: 100, dh: 50 });
    const q = placePhoto(1000, 2000, { x: 0, y: 0, w: 100, h: 100 }, 'contain');
    expect(q).toMatchObject({ dx: 25, dy: 0, dw: 50, dh: 100 });
  });
  it('sorgente vuota non produce NaN', () => {
    const p = placePhoto(0, 0, { x: 0, y: 0, w: 10, h: 10 }, 'fill');
    expect(p.dw).toBe(0);
    expect(Number.isNaN(p.sw)).toBe(false);
  });
});

describe('dimensioni e utilità', () => {
  it('tela con il lato lungo uguale al limite', () => {
    expect(canvasSize('1:1', 2048)).toEqual({ w: 2048, h: 2048 });
    expect(canvasSize('16:9', 1920)).toEqual({ w: 1920, h: 1080 });
    expect(canvasSize('9:16', 1920)).toEqual({ w: 1080, h: 1920 });
    expect(canvasSize('4:5', 2000)).toEqual({ w: 1600, h: 2000 });
    expect(canvasSize('a4', 2970)).toEqual({ w: 2100, h: 2970 });
  });
  it('il lato è limitato a 256-4096', () => {
    expect(canvasSize('1:1', 99999)).toEqual({ w: 4096, h: 4096 });
    expect(canvasSize('1:1', 10)).toEqual({ w: 256, h: 256 });
    expect(canvasSize('1:1', Number.NaN)).toEqual({ w: 2048, h: 2048 });
  });
  it('raggio degli angoli limitato a metà della cella', () => {
    expect(cornerRadius(1000, 1000, 5, { x: 0, y: 0, w: 400, h: 400 })).toBe(50);
    expect(cornerRadius(1000, 1000, 25, { x: 0, y: 0, w: 100, h: 60 })).toBe(30);
  });
  it('riordino', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a'], 5, 1)).toEqual(['a']);
  });
  it('colore, numeri ed estensioni', () => {
    expect(isHexColor('#a1B2c3')).toBe(true);
    expect(isHexColor('red')).toBe(false);
    expect(isHexColor('#fff')).toBe(false);
    expect(clampInt('7', 0, 10, 2)).toBe(7);
    expect(clampInt('x', 0, 10, 2)).toBe(2);
    expect(clampInt(99, 0, 10, 2)).toBe(10);
    expect(extensionFor('image/jpeg')).toBe('jpg');
    expect(extensionFor('image/webp')).toBe('webp');
    expect(extensionFor('image/png')).toBe('png');
  });
});

describe('link di condivisione', () => {
  it('accetta le impostazioni e scarta valori fuori limite', () => {
    expect(validateState(SHARE_SCHEMA, { layout: 'rows', ratio: '4:5', gap: 3 })).toMatchObject({ layout: 'rows', ratio: '4:5', gap: 3 });
    expect(validateState(SHARE_SCHEMA, { layout: 'evil' })?.['layout']).toBeUndefined();
    expect(validateState(SHARE_SCHEMA, { side: 99999 })?.['side']).toBeUndefined();
  });
});
