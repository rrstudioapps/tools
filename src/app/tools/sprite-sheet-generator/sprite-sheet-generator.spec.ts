// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULT_SETTINGS,
  LAYOUTS,
  LIMITS,
  className,
  clampNumber,
  fitsCanvas,
  isValidPrefix,
  layoutSheet,
  toCss,
  toJson,
  uniqueNames,
  type Sheet,
  type SheetSettings,
  type Source,
} from './sprite-sheet-generator';

const src = (width: number, height: number, name = 'a.png'): Source => ({ name, width, height });
const settings = (p: Partial<SheetSettings> = {}): SheetSettings => ({ ...DEFAULT_SETTINGS, padding: 0, ...p });

/** Nessuna sovrapposizione, anche considerando lo spazio richiesto. */
function separated(sheet: Sheet, gap: number): boolean {
  return sheet.frames.every((a, i) =>
    sheet.frames.every((b, j) => i === j || a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y),
  );
}

describe('sprite-sheet-generator', () => {
  it('nomi di classe unici e sicuri', () => {
    expect(className('Icone/Freccia Sù@2x.PNG')).toBe('freccia-su');
    expect(className('✓.png')).toBe('img');
    expect(uniqueNames(['a.png', 'A.jpg', 'a-2.png'])).toEqual(['a', 'a-2', 'a-2-2']);
    expect(isValidPrefix('icon-1')).toBe(true);
    expect(isValidPrefix('1icon')).toBe(false);
    expect(isValidPrefix('a b')).toBe(false);
    expect(isValidPrefix('x}')).toBe(false);
    expect(isValidPrefix('a'.repeat(41))).toBe(false);
  });

  it('impacchetta quattro quadrati in 2 × 2', () => {
    const sheet = layoutSheet([src(10, 10), src(10, 10), src(10, 10), src(10, 10)], settings());
    expect([sheet.width, sheet.height]).toEqual([20, 20]);
    expect(separated(sheet, 0)).toBe(true);
  });

  it('impacchetta misure diverse senza sovrapposizioni e rispettando lo spazio', () => {
    const list = Array.from({ length: 60 }, (_, i) => src(5 + ((i * 37) % 41), 5 + ((i * 53) % 29)));
    const sheet = layoutSheet(list, settings({ padding: 3, margin: 5 }));
    expect(separated(sheet, 3)).toBe(true);
    expect(sheet.frames.every((f) => f.x >= 5 && f.y >= 5 && f.x + f.w <= sheet.width - 5 && f.y + f.h <= sheet.height - 5)).toBe(true);
    const used = list.reduce((t, s) => t + (s.width + 3) * (s.height + 3), 0);
    expect(used / (sheet.width * sheet.height)).toBeGreaterThan(0.7);
  });

  it('riga, colonna e griglia', () => {
    const list = [src(10, 20), src(30, 5), src(8, 8)];
    const size = (p: Partial<SheetSettings>) => {
      const s = layoutSheet(list, settings({ padding: 2, ...p }));
      return [s.width, s.height];
    };
    expect(size({ layout: 'row' })).toEqual([52, 20]);
    expect(size({ layout: 'column' })).toEqual([30, 37]);
    expect(size({ layout: 'grid', columns: 2 })).toEqual([62, 30]);
    for (const layout of LAYOUTS) expect(separated(layoutSheet(list, settings({ layout, padding: 2 })), 2)).toBe(true);
    expect(layoutSheet([], settings()).frames).toEqual([]);
  });

  it('CSS con posizioni e media query retina', () => {
    const sheet = layoutSheet([src(21, 20, 'uno@2x.png'), src(20, 20, 'due@2x.png')], settings({ layout: 'row', retina: true }));
    expect([sheet.width, sheet.height, sheet.scale]).toEqual([21, 10, 2]);
    const css = toCss(sheet, 'ic');
    expect(css).toContain('.ic-uno {\n  width: 11px;\n  height: 10px;\n  background-position: 0 0;\n}');
    expect(css).toContain('.ic-due {\n  width: 10px;\n  height: 10px;\n  background-position: -11px 0;\n}');
    expect(css).toContain("url('sprite@2x.png');\n    background-size: 21px 10px;");
    expect(toCss(layoutSheet([src(4, 4)], settings()), 'ic')).not.toContain('@media');
  });

  it('JSON 1x e 2x', () => {
    const sheet = layoutSheet([src(21, 20, 'uno.png'), src(20, 20, 'due.png')], settings({ layout: 'row', retina: true }));
    const one = JSON.parse(toJson(sheet, 1));
    const two = JSON.parse(toJson(sheet, 2));
    expect(one.meta).toEqual({ image: 'sprite.png', size: { w: 21, h: 10 }, scale: '1' });
    expect(two.meta).toEqual({ image: 'sprite@2x.png', size: { w: 42, h: 20 }, scale: '2' });
    expect(two.frames.uno.frame).toEqual({ x: 0, y: 0, w: 21, h: 20 });
    expect(two.frames.due.frame).toEqual({ x: 22, y: 0, w: 20, h: 20 });
  });

  it('limiti', () => {
    expect(fitsCanvas(layoutSheet([src(8192, 100)], settings()))).toBe(true);
    expect(fitsCanvas(layoutSheet([src(8193, 100)], settings()))).toBe(false);
    expect(fitsCanvas(layoutSheet([src(8000, 8000)], settings()))).toBe(false);
    expect(clampNumber('padding', '-3', 2)).toBe(LIMITS.padding.min);
    expect(clampNumber('columns', '', 4)).toBe(4);
  });
});
