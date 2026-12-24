// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  CVD_TYPES, MAX_PALETTE, distance, findConfusions, fitSize, outputName, parsePalette, simulateColor, simulatePixels,
  type CvdType, type Rgb,
} from './color-blindness-simulator';

const rgb = (r: number, g: number, b: number): Rgb => ({ r, g, b });

describe('simulazione dei colori', () => {
  // attesi calcolati a parte dalle matrici di libDaltonLens (RGB lineare → sRGB)
  const cases: [Rgb, CvdType, Rgb][] = [
    [rgb(255, 0, 0), 'protan', rgb(94, 94, 13)],
    [rgb(255, 0, 0), 'deutan', rgb(147, 147, 0)],
    [rgb(255, 0, 0), 'tritan', rgb(255, 0, 78)],
    [rgb(255, 0, 0), 'achroma', rgb(127, 127, 127)],
    [rgb(0, 255, 0), 'protan', rgb(242, 242, 0)],
    [rgb(0, 255, 0), 'deutan', rgb(219, 219, 41)],
    [rgb(0, 255, 0), 'tritan', rgb(121, 233, 255)],
    [rgb(0, 0, 255), 'tritan', rgb(0, 98, 136)],
    [rgb(0, 0, 255), 'achroma', rgb(76, 76, 76)],
  ];
  it.each(cases)('%o %s', (color, type, expected) => {
    expect(simulateColor(color, type)).toEqual(expected);
  });

  it('bianco, nero e grigi restano invariati', () => {
    for (const type of CVD_TYPES) {
      for (const v of [0, 1, 17, 128, 254, 255]) expect(simulateColor(rgb(v, v, v), type)).toEqual(rgb(v, v, v));
    }
  });

  it('il buffer segue la simulazione dei singoli colori e conserva l\'alfa', () => {
    const data = Uint8ClampedArray.from([255, 0, 0, 10, 0, 255, 0, 200, 12, 34, 56, 0]);
    for (const type of CVD_TYPES) {
      const out = simulatePixels(data, type);
      for (let i = 0; i < data.length; i += 4) {
        const c = simulateColor(rgb(data[i]!, data[i + 1]!, data[i + 2]!), type);
        expect(Math.abs(out[i]! - c.r)).toBeLessThanOrEqual(1);
        expect(Math.abs(out[i + 1]! - c.g)).toBeLessThanOrEqual(1);
        expect(Math.abs(out[i + 2]! - c.b)).toBeLessThanOrEqual(1);
        expect(out[i + 3]).toBe(data[i + 3]);
      }
    }
    expect(data[0]).toBe(255);
  });
});

describe('palette', () => {
  it('legge righe, virgole, spazi e funzioni CSS', () => {
    const p = parsePalette('#f00, #00ff00 blue\nrgb(1, 2, 3); hsl(0 100% 50%)\n');
    expect(p.colors).toEqual(['#ff0000', '#00ff00', '#0000ff', '#010203']);
    expect(p.invalid).toEqual([]);
  });
  it('segnala i pezzi non validi e ignora il vuoto', () => {
    expect(parsePalette('').colors).toEqual([]);
    expect(parsePalette('#f00 pippo rgb(,)').invalid).toEqual(['pippo', 'rgb(,)']);
  });
  it('limita il numero di colori', () => {
    const many = Array.from({ length: MAX_PALETTE + 3 }, (_, i) => '#0000' + i.toString(16).padStart(2, '0')).join('\n');
    const p = parsePalette(many);
    expect(p.colors).toHaveLength(MAX_PALETTE);
    expect(p.truncated).toBe(true);
  });
});

describe('confusioni', () => {
  it('distanza nulla fra colori uguali, 100 fra bianco e nero', () => {
    expect(distance(rgb(9, 9, 9), rgb(9, 9, 9))).toBe(0);
    expect(distance(rgb(0, 0, 0), rgb(255, 255, 255))).toBeCloseTo(100, 1);
  });
  it('rosso e il suo simulato deutan si confondono solo per chi è deutan', () => {
    const found = findConfusions(['#ff0000', '#939300']);
    expect(found.map((c) => c.type)).toContain('deutan');
    expect(found.find((c) => c.type === 'deutan')!.after).toBeLessThan(1);
  });
  it('non segnala bianco e nero né colori già simili', () => {
    expect(findConfusions(['#000000', '#ffffff'])).toEqual([]);
    expect(findConfusions(['#ff0000', '#fe0000'])).toEqual([]);
  });
});

describe('utilità immagine', () => {
  it('riduce solo se serve', () => {
    expect(fitSize(4000, 2000, 2000)).toEqual({ w: 2000, h: 1000 });
    expect(fitSize(10, 20, 2000)).toEqual({ w: 10, h: 20 });
    expect(fitSize(10000, 1, 2000)).toEqual({ w: 2000, h: 1 });
  });
  it('nome del file', () => {
    expect(outputName('grafico.v2.png', 'deuteranopia')).toBe('grafico.v2-deuteranopia.png');
    expect(outputName('.png', 'protanopia')).toBe('image-protanopia.png');
    expect(outputName('a/b.jpg', 'x')).toBe('a_b-x.png');
  });
});
