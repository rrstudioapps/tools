// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { DEFAULT_SETTINGS, PATTERNS, anglesFor, buildTile, clampInt, cssSnippet, dataUri, maxThickness, snapAngle, type PatternSettings } from './svg-pattern-generator';

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const make = (change: Partial<PatternSettings>) => buildTile({ ...DEFAULT_SETTINGS, ...change });

/** Posizioni nella piastrella dei centri delle celle, ricondotte modulo i lati. */
function centres(s: Partial<PatternSettings>): { inside: Set<string> } {
  const tile = make(s);
  const doc = parse(tile.svg);
  const circle = doc.querySelector('defs circle')!;
  const m = doc.querySelector('g[transform]')?.getAttribute('transform')?.match(/-?[\d.]+/g)?.map(Number) ?? [1, 0, 0, 1];
  const points = [...doc.querySelectorAll('use')].map((u): [number, number] => {
    const x = Number(u.getAttribute('x')) + Number(circle.getAttribute('cx'));
    const y = Number(u.getAttribute('y')) + Number(circle.getAttribute('cy'));
    return [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
  });
  const inside = new Set(points.filter(([x, y]) => x > -0.01 && x < tile.width - 0.01 && y > -0.01 && y < tile.height - 0.01).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`));
  return { inside };
}

describe('piastrella', () => {
  it('ogni motivo è un SVG valido con lati interi, a ogni angolo consentito', () => {
    for (const type of PATTERNS)
      for (const a of anglesFor(type)) {
        const tile = make({ type, angle: a.deg });
        expect(parse(tile.svg).querySelector('parsererror')).toBeNull();
        expect(Number.isInteger(tile.width) && Number.isInteger(tile.height)).toBe(true);
        expect(tile.svg).not.toMatch(/NaN|Infinity/);
      }
  });
  it('bordi continui: il disegno traslato di un lato coincide con sé stesso, anche ruotato', () => {
    for (const angle of [0, 18.4, 45, 56.3, 135, 288.4]) {
      const tile = make({ type: 'dots', angle });
      const a = snapAngle('dots', angle);
      const hyp = Math.hypot(a.n, a.m);
      const cell = tile.width / hyp;
      const theta = a.quadrant * (Math.PI / 2) + Math.atan2(a.m, a.n);
      // un centro traslato di un lato, riportato nel sistema non ruotato, cade ancora su un centro
      for (const [dx, dy] of [[tile.width, 0], [0, tile.height]]) {
        const u = (dx * Math.cos(theta) + dy * Math.sin(theta)) / cell;
        const v = (-dx * Math.sin(theta) + dy * Math.cos(theta)) / cell;
        expect(Math.abs(u - Math.round(u))).toBeLessThan(1e-9);
        expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-9);
      }
      // e le copie generate riempiono la piastrella senza buchi: un centro per ogni cella di area
      expect(centres({ type: 'dots', angle }).inside.size, `${angle}`).toBe(a.n * a.n + a.m * a.m);
    }
  });
  it('a 45 gradi il lato è il passo per radice di 2, arrotondato', () => {
    expect(make({ step: 32, angle: 45 })).toMatchObject({ width: 45, height: 45 });
    expect(make({ step: 32, angle: 0 })).toMatchObject({ width: 32, height: 32 });
  });
  it('nido d\'ape: passo per radice di 3, lati scambiati a 90 gradi', () => {
    expect(make({ type: 'hexagons', step: 40 })).toMatchObject({ width: 40, height: 69 });
    expect(make({ type: 'hexagons', step: 40, angle: 90 })).toMatchObject({ width: 69, height: 40 });
  });
  it('trasparenza, ingrandimento e colori non validi', () => {
    expect(make({ transparent: true }).svg).not.toContain('<rect');
    expect(buildTile(DEFAULT_SETTINGS, 3).svg).toContain('width="96" height="96" viewBox="0 0 32 32"');
    expect(make({ color: '"><script>', background: 'x' }).svg).not.toContain('script');
  });
  it('lo spessore non supera il massimo del motivo', () => {
    expect(maxThickness('stripes', 20)).toBe(10);
    expect(maxThickness('dots', 200)).toBe(100);
    expect(make({ type: 'stripes', step: 20, thickness: 90 }).svg).toContain('stroke-width="10"');
  });
});

describe('angoli e valori', () => {
  it('32 angoli per i reticoli quadrati, 4 per gli esagoni', () => {
    expect(anglesFor('dots')).toHaveLength(32);
    expect(anglesFor('hexagons').map((a) => a.deg)).toEqual([0, 90, 180, 270]);
  });
  it('aggancio all\'angolo più vicino, anche oltre il giro', () => {
    expect(snapAngle('dots', 44).deg).toBe(45);
    expect(snapAngle('dots', 359).deg).toBe(0);
    expect(snapAngle('dots', -90).deg).toBe(270);
    expect(snapAngle('hexagons', 50).deg).toBe(90);
    expect(snapAngle('dots', NaN).deg).toBe(0);
  });
  it('limiti', () => {
    expect(clampInt(5000, 'step', 32)).toBe(200);
    expect(clampInt('', 'step', 32)).toBe(32);
    expect(clampInt('2.6', 'scale', 1)).toBe(3);
  });
});

describe('CSS', () => {
  it('data URI codificato e reversibile', () => {
    const tile = make({});
    const uri = dataUri(tile.svg);
    expect(uri).not.toMatch(/[<>#"\s]/);
    expect(decodeURIComponent(uri.slice(uri.indexOf(',') + 1))).toBe(tile.svg);
    expect(cssSnippet(DEFAULT_SETTINGS, tile)).toBe(`background-color: #f1faee;\nbackground-image: url("${uri}");\nbackground-size: 32px 32px;`);
    expect(cssSnippet({ ...DEFAULT_SETTINGS, transparent: true }, tile)).not.toContain('background-color');
  });
});
