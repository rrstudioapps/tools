// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULT_BLOB, DEFAULT_CLIP, DEFAULT_WAVE, MAX_POINTS, POLYGONS, RADIUS_PRESETS, addPoint, blobPath, blobSvg, borderRadius, clipPath, formatPoints,
  isHexColor, parsePoints, parseRadii, waveCss, waveLayers, waveSvg,
} from './css-shape-generator';

describe('border-radius', () => {
  it('accorcia come le scorciatoie CSS', () => {
    expect(borderRadius([10, 10, 10, 10, 10, 10, 10, 10], 'px')).toBe('10px');
    expect(borderRadius([10, 20, 10, 20, 10, 20, 10, 20], '%')).toBe('10% 20%');
    expect(borderRadius([10, 20, 30, 20, 10, 20, 30, 20], '%')).toBe('10% 20% 30%');
    expect(borderRadius([1, 2, 3, 4, 1, 2, 3, 4], 'px')).toBe('1px 2px 3px 4px');
  });

  it('separa gli assi con la barra e scrive 0 senza unità', () => {
    expect(borderRadius([30, 70, 70, 30, 30, 30, 70, 70], '%')).toBe('30% 70% 70% 30% / 30% 30% 70% 70%');
    expect(borderRadius([80, 0, 80, 0, 80, 0, 80, 0], '%')).toBe('80% 0');
  });

  it('legge gli otto valori e li limita', () => {
    expect(parseRadii('1,2,3,4,5,6,7,900', '%')).toEqual([1, 2, 3, 4, 5, 6, 7, 100]);
    expect(parseRadii('1,2,3', 'px')).toBeNull();
    expect(parseRadii('a,2,3,4,5,6,7,8', 'px')).toBeNull();
    for (const p of RADIUS_PRESETS) expect(p.radii).toHaveLength(8);
  });
});

describe('blob', () => {
  it('è deterministico con lo stesso seme', () => {
    expect(blobPath(DEFAULT_BLOB)).toBe(blobPath({ ...DEFAULT_BLOB }));
    expect(blobPath(DEFAULT_BLOB)).not.toBe(blobPath({ ...DEFAULT_BLOB, seed: 43 }));
  });

  it('ha un tratto per vertice ed è chiuso', () => {
    const d = blobPath({ points: 5, irregularity: 100, seed: 1 });
    expect(d.match(/C/g)).toHaveLength(5);
    expect(d.endsWith('Z')).toBe(true);
    expect(blobPath({ points: 99, irregularity: 0, seed: 1 }).match(/C/g)).toHaveLength(20);
  });

  it('resta dentro il riquadro anche ai limiti', () => {
    for (let seed = 0; seed < 50; seed++) {
      const values = blobPath({ points: 3 + (seed % 18), irregularity: 100, seed }).match(/-?\d+(\.\d+)?/g)!.map(Number);
      expect(values.every((v) => v >= 0 && v <= 200)).toBe(true);
    }
  });

  it('produce un SVG con colore e percorso', () => {
    expect(blobSvg('M0 0Z', '#112233')).toContain('<path fill="#112233" d="M0 0Z"/>');
  });
});

describe('onde', () => {
  it('regolare: creste e ventri alternati, chiusa in basso', () => {
    const [layer] = waveLayers(DEFAULT_WAVE);
    expect(layer.d.startsWith('M0 100C')).toBe(true);
    expect(layer.d).toContain(' 240 220C');
    expect(layer.d.endsWith('L1440 320L0 320Z')).toBe(true);
    expect(layer.opacity).toBe(1);
  });

  it('capovolta si appende in alto', () => {
    const [layer] = waveLayers({ ...DEFAULT_WAVE, flip: true });
    expect(layer.d.startsWith('M0 220C')).toBe(true);
    expect(layer.d.endsWith('L1440 0L0 0Z')).toBe(true);
  });

  it('gli strati crescono in opacità e restano nel riquadro', () => {
    const layers = waveLayers({ count: 10, amplitude: 999, seed: 7, layers: 3, flip: false });
    expect(layers.map((l) => l.opacity)).toEqual([0.33, 0.67, 1]);
    const values = layers.flatMap((l) => l.d.match(/\d+(\.\d+)?/g)!.map(Number));
    expect(values.every((v) => v >= 0 && v <= 1440)).toBe(true);
  });

  it('scrive SVG e CSS con URL di dati', () => {
    const svg = waveSvg(waveLayers({ ...DEFAULT_WAVE, layers: 2 }), '#000000');
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toContain('fill-opacity="0.5"');
    const css = waveCss(svg);
    expect(css).toContain('url("data:image/svg+xml,%3Csvg');
    expect(css).not.toContain('#');
  });

  it('riconosce solo colori esadecimali completi', () => {
    expect(isHexColor('#a1B2c3')).toBe(true);
    for (const bad of ['#abc', 'red', '#12345g', '"><x']) expect(isHexColor(bad)).toBe(false);
  });
});

describe('clip-path', () => {
  it('scrive le quattro forme', () => {
    const tri = parsePoints('50 0, 100% 100%, 0 100')!;
    expect(clipPath('polygon', tri, DEFAULT_CLIP)).toBe('polygon(50% 0, 100% 100%, 0 100%)');
    expect(clipPath('circle', tri, DEFAULT_CLIP)).toBe('circle(50% at 50% 50%)');
    expect(clipPath('ellipse', tri, DEFAULT_CLIP)).toBe('ellipse(50% 35% at 50% 50%)');
    expect(clipPath('inset', tri, DEFAULT_CLIP)).toBe('inset(10%)');
    expect(clipPath('inset', tri, { ...DEFAULT_CLIP, left: 0, round: 5 })).toBe('inset(10% 10% 10% 0 round 5%)');
  });

  it('rifiuta elenchi di punti non validi', () => {
    for (const bad of ['', '0 0, 1 1', '0 0, 1 1, 101 0', '0 0, 1, 2 2', '-1 0, 1 1, 2 2', Array(MAX_POINTS + 1).fill('1 1').join(',')]) {
      expect(parsePoints(bad), bad).toBeNull();
    }
  });

  it('ha preset rileggibili', () => {
    for (const p of POLYGONS) expect(formatPoints(parsePoints(p.points)!), p.id).toBe(p.points);
  });

  it('aggiunge un punto a metà del lato di chiusura, fino al massimo', () => {
    expect(addPoint([[0, 0], [100, 0], [100, 100]])[3]).toEqual([50, 50]);
    const full = parsePoints(Array(MAX_POINTS).fill('1 1').join(','))!;
    expect(addPoint(full)).toHaveLength(MAX_POINTS);
  });
});
