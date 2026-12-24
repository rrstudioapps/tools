// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { layoutLayer } from '../image-add-text/image-add-text';
import { DEFAULT_STYLE, clampValue, layoutBar, newCaption, overlayStyle, toLayer } from './meme-generator';

/** Misura finta: ogni carattere largo 10. */
const measure = (s: string): number => Array.from(s).length * 10;

describe('didascalie', () => {
  it('alto, basso e libero', () => {
    expect(newCaption(1, 'top')).toMatchObject({ anchor: 'top', y: 0.02, x: 0.5, text: '' });
    expect(newCaption(2, 'bottom')).toMatchObject({ anchor: 'bottom', y: 0.98 });
    expect(newCaption(3, 'free')).toMatchObject({ anchor: 'middle', y: 0.5, size: 8 });
  });
  it('il livello prende stile comune e misure proprie', () => {
    const layer = toLayer({ ...newCaption(1, 'top'), text: 'ciao', size: 20, width: 50, x: 2 }, { ...DEFAULT_STYLE, color: '#ff0000' });
    expect(layer).toMatchObject({ text: 'ciao', size: 20, width: 50, x: 1, y: 0.02, anchor: 'top', color: '#ff0000', font: 'impact', uppercase: true, box: false });
    const out = layoutLayer(layer, 200, 100, measure);
    expect(out.lines[0].text).toBe('CIAO');
    expect(out.box.y).toBeCloseTo(2, 5);
  });
});

describe('fascia bianca', () => {
  it('senza testo è alta zero', () => {
    expect(layoutBar('  \n ', 8, 400, 300, measure)).toMatchObject({ height: 0, lines: [] });
  });
  it('va a capo e centra le righe', () => {
    // corpo 10% di 100 = 10 px; larghezza utile 94 px: «uno due» (70) entra, «tre» va sotto
    const bar = layoutBar('uno due tre', 10, 100, 200, measure);
    expect(bar.lines.map((l) => [l.text, l.x, l.y])).toEqual([
      ['uno due', 15, 11],
      ['tre', 35, 23],
    ]);
    expect(bar.height).toBe(34);
    expect(bar.font).toContain('bold 10px');
  });
  it('i riquadri scendono di quanto è alta la fascia', () => {
    expect(overlayStyle({ x: 10, y: 0, w: 50, h: 20 }, 100, 80, 20)).toEqual({ left: '10%', top: '20%', width: '50%', height: '20%' });
  });
});

describe('valori', () => {
  it('limiti, virgola italiana e valori non validi', () => {
    expect(clampValue('12,6', 'size', 5)).toBe(13);
    expect(clampValue(200, 'position', 5)).toBe(100);
    expect(clampValue(-4, 'outline', 5)).toBe(0);
    expect(clampValue('', 'width', 96)).toBe(96);
    expect(clampValue(undefined, 'barSize', 7)).toBe(7);
  });
});
