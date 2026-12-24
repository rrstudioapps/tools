// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULT_STYLE, MAX_TEXT, MEME_STYLE, arrowStep, boxToPercent, clampNumber, clampUnit, fontSizePx, fontString, layoutLayer, memeLayers,
  moveBy, newLayer, outputName, pickStyle, wrapLines,
} from './image-add-text';

/** Misura finta: ogni carattere largo 10. */
const measure = (s: string): number => Array.from(s).length * 10;

describe('a capo', () => {
  it('per parole, entro la larghezza', () => {
    expect(wrapLines('uno due tre', 70, measure)).toEqual(['uno due', 'tre']);
  });
  it('tiene gli a capo scritti e le righe vuote', () => {
    expect(wrapLines('a\r\n\nb', 100, measure)).toEqual(['a', '', 'b']);
  });
  it('spezza le parole troppo lunghe', () => {
    expect(wrapLines('ab abcdefg', 30, measure)).toEqual(['ab', 'abc', 'def', 'g']);
  });
  it('non spezza un carattere composto e avanza anche se un carattere non ci sta', () => {
    expect(wrapLines('👍🏽👍🏽', 20, measure)).toEqual(['👍🏽', '👍🏽']);
    expect(wrapLines('ab', 1, measure)).toEqual(['a', 'b']);
  });
});

describe('impaginazione', () => {
  const layer = newLayer(1, 'ab\nabcd', { ...DEFAULT_STYLE, size: 10, align: 'right' });
  it('corpo in percentuale del lato corto', () => {
    expect(fontSizePx(10, 800, 400)).toBe(40);
    expect(fontSizePx(1, 10, 10)).toBe(1);
  });
  it('blocco centrato e righe allineate a destra', () => {
    const l = layoutLayer(layer, 800, 400, measure);
    expect(l.px).toBe(40);
    expect(l.box).toEqual({ x: 370, y: 142, w: 60, h: 116 });
    expect(l.lines.map((x) => [x.text, x.x, x.y])).toEqual([
      ['ab', 400, 176],
      ['abcd', 380, 224],
    ]);
  });
  it('ancora in alto e in basso, maiuscolo', () => {
    const top = layoutLayer({ ...layer, anchor: 'top', y: 0, uppercase: true }, 800, 400, measure);
    expect(top.box.y).toBe(0);
    expect(top.lines[0].text).toBe('AB');
    const bottom = layoutLayer({ ...layer, anchor: 'bottom', y: 1 }, 800, 400, measure);
    expect(bottom.box.y + bottom.box.h).toBe(400);
  });
  it('testo vuoto: il riquadro resta afferrabile', () => {
    expect(layoutLayer(newLayer(2, '', DEFAULT_STYLE), 800, 400, measure).box.w).toBeGreaterThan(0);
  });
  it('percentuali del riquadro', () => {
    expect(boxToPercent({ x: 80, y: 40, w: 400, h: 100 }, 800, 400)).toEqual({ left: '10%', top: '10%', width: '50%', height: '25%' });
  });
});

describe('stile e posizione', () => {
  it('stringa del font', () => {
    expect(fontString({ ...DEFAULT_STYLE, italic: true }, 20)).toMatch(/^italic bold 20px system-ui/);
  });
  it('limiti numerici', () => {
    expect(clampNumber(500, 'size')).toBe(40);
    expect(clampNumber(-1, 'outline')).toBe(0);
    expect(clampNumber(Number.NaN, 'width')).toBe(10);
    expect(clampUnit(-0.2)).toBe(0);
    expect(clampUnit(Number.NaN)).toBe(0.5);
  });
  it('frecce e spostamento dentro i bordi', () => {
    expect(arrowStep('ArrowLeft', false)).toEqual([-0.005, 0]);
    expect(arrowStep('ArrowDown', true)).toEqual([0, 0.05]);
    expect(arrowStep('a', false)).toBeNull();
    expect(moveBy(newLayer(1, 'x', DEFAULT_STYLE), 2, -2)).toEqual({ x: 1, y: 0 });
  });
  it('meme: due testi ancorati', () => {
    const [a, b] = memeLayers([3, 4], 'su', 'giù');
    expect([a.id, a.anchor, b.id, b.anchor]).toEqual([3, 'top', 4, 'bottom']);
    expect(pickStyle(a)).toEqual(MEME_STYLE);
  });
  it('testo troncato e nome del file', () => {
    expect(newLayer(1, 'x'.repeat(MAX_TEXT + 5), DEFAULT_STYLE).text).toHaveLength(MAX_TEXT);
    expect(outputName('foto.mare.PNG', 'testo', 'jpeg')).toBe('foto.mare-testo.jpg');
    expect(outputName('.png', 'text', 'webp')).toBe('image-text.webp');
  });
});
