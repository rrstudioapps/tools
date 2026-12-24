// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  CHARSETS, MAX_CUSTOM, MAX_ROWS, adjust, cellColor, charIndex, clampCols, gridSize, luminance, outputName, rampOf, sampleCells, toAscii,
  toHtml, toText,
} from './image-to-ascii';

const none = { invert: false, brightness: 0, contrast: 0 };
const rgba = (...px: number[][]): Uint8ClampedArray => new Uint8ClampedArray(px.flat());

describe('rampe e griglia', () => {
  it('la rampa dettagliata è quella di Bourke: 70 livelli, dallo spazio al dollaro', () => {
    expect(CHARSETS.detailed).toHaveLength(70);
    expect(CHARSETS.detailed.startsWith(' .\'`^')).toBe(true);
    expect(CHARSETS.detailed.endsWith('%B@$')).toBe(true);
  });
  it('caratteri personali: almeno due, senza controlli, con limite', () => {
    expect(rampOf('custom', 'x')).toBeNull();
    expect(rampOf('custom', '\n\t')).toBeNull();
    expect(rampOf('custom', ' o\nO')).toEqual([' ', 'o', 'O']);
    expect(rampOf('custom', 'a'.repeat(200))).toHaveLength(MAX_CUSTOM);
    expect(rampOf('blocks', '')).toHaveLength(5);
  });
  it('proporzioni con celle alte il doppio', () => {
    expect(gridSize(200, 100, 20)).toEqual({ cols: 20, rows: 5 });
    expect(gridSize(1000, 1, 10)).toEqual({ cols: 10, rows: 1 });
  });
  it('immagine altissima: righe limitate e colonne ridotte', () => {
    expect(gridSize(100, 10000, 100)).toEqual({ cols: 12, rows: MAX_ROWS });
  });
  it('colonne limitate', () => {
    expect([clampCols(1), clampCols(9999), clampCols(Number.NaN)]).toEqual([10, 300, 100]);
  });
});

describe('campionamento', () => {
  it('media per cella', () => {
    const d = rgba([0, 0, 0, 255], [100, 100, 100, 255], [255, 0, 0, 255], [255, 0, 0, 255]);
    expect(Array.from(sampleCells(d, 4, 1, 2, 1, 255))).toEqual([50, 50, 50, 255, 0, 0]);
  });
  it('trasparenza composta sullo sfondo', () => {
    expect(Array.from(sampleCells(rgba([0, 0, 0, 0]), 1, 1, 1, 1, 255))).toEqual([255, 255, 255]);
    expect(Array.from(sampleCells(rgba([255, 255, 255, 0]), 1, 1, 1, 1, 17))).toEqual([17, 17, 17]);
  });
  it('più celle che pixel', () => {
    expect(Array.from(sampleCells(rgba([9, 9, 9, 255]), 1, 1, 2, 1, 0))).toEqual([9, 9, 9, 9, 9, 9]);
  });
});

describe('conversione', () => {
  it('pesi Rec. 709', () => {
    expect(luminance(255, 0, 0)).toBeCloseTo(54.213, 3);
    expect(luminance(0, 255, 0)).toBeCloseTo(182.376, 3);
    expect(luminance(255, 255, 255)).toBeCloseTo(255, 5);
  });
  it('indice della rampa, normale e invertito', () => {
    expect([charIndex(0, 10, false), charIndex(255, 10, false)]).toEqual([9, 0]);
    expect([charIndex(0, 10, true), charIndex(255, 10, true)]).toEqual([0, 9]);
  });
  it('luminosità e contrasto', () => {
    expect(adjust(100, 0, 0)).toBeCloseTo(100, 8);
    expect(adjust(100, 100, 0)).toBe(255);
    expect(adjust(100, 0, 100)).toBe(0);
    expect(adjust(200, 0, -100)).toBeCloseTo(128, 0);
  });
  const cells = new Uint8ClampedArray([0, 0, 0, 255, 255, 255]);
  const art = toAscii(cells, 2, 1, rampOf('standard', '')!, none);
  it('testo senza spazi in coda', () => {
    expect(toText(art)).toBe('@');
    expect(toText(toAscii(cells, 2, 1, rampOf('standard', '')!, { ...none, invert: true }))).toBe(' @');
  });
  it('colore arrotondato entro 255', () => {
    expect(cellColor(art, 0, 0)).toBe('#000000');
    expect(cellColor(art, 0, 1)).toBe('#ffffff');
  });
  it('HTML: caratteri speciali protetti e span uniti per colore', () => {
    const html = toHtml(toAscii(new Uint8ClampedArray(6), 2, 1, ['<', '&'], none), { color: true, invert: false, lang: 'en' });
    expect(html).toContain('<pre><span style="color:#000000">&amp;&amp;</span></pre>');
    expect(html).toContain('<html lang="en">');
    expect(toHtml(art, { color: false, invert: true, lang: 'it' })).toContain('background:#111111');
  });
  it('nome del file', () => {
    expect(outputName('gatto.jpg', 'txt')).toBe('gatto-ascii.txt');
    expect(outputName('', 'png')).toBe('image-ascii.png');
  });
});
