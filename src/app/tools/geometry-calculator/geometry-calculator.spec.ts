// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { SHAPES, compute, shapeById, solveMain, type DimKey, type OutKey, type ShapeId } from './geometry-calculator';

const values = (id: ShapeId): Partial<Record<DimKey, number>> => {
  const s = shapeById(id);
  return Object.fromEntries(s.dims.map((d, i) => [d, Number(s.defaults[i])]));
};
function out(id: ShapeId, dims: Partial<Record<DimKey, number>>): Partial<Record<OutKey, number>> {
  const r = compute(shapeById(id), dims);
  if (!r.ok) throw new Error(r.error);
  return Object.fromEntries(r.rows.map((row) => [row.key, row.value]));
}

describe('figure piane', () => {
  it('ha venti figure distinte, sette solide', () => {
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(20);
    expect(SHAPES.filter((s) => s.solid)).toHaveLength(7);
  });
  it('quadrilateri e triangoli con valori noti', () => {
    expect(out('square', { l: 5 })).toMatchObject({ area: 25, perimeter: 20 });
    expect(out('rectangle', { a: 3, b: 4 })).toMatchObject({ area: 12, perimeter: 14, diagonal: 5 });
    expect(out('parallelogram', { base: 8, h: 4, side: 5 })).toMatchObject({ area: 32, perimeter: 26 });
    expect(out('rightTriangle', { a: 3, b: 4 })).toMatchObject({ area: 6, hypotenuse: 5, perimeter: 12 });
    expect(out('isosceles', { base: 6, h: 4 })).toMatchObject({ area: 12, leg: 5, perimeter: 16 });
    expect(out('rhombus', { d1: 8, d2: 6 })).toMatchObject({ area: 24, side: 5, perimeter: 20 });
    expect(out('trapezoid', { B: 10, bm: 4, h: 4 })).toMatchObject({ area: 28, leg: 5, perimeter: 24 });
    expect(out('equilateral', { l: 2 }).area).toBeCloseTo(Math.sqrt(3), 12);
  });
  it('cerchio, settore, corona, ellisse, poligono', () => {
    expect(out('circle', { r: 1 }).area).toBeCloseTo(Math.PI, 12);
    expect(out('sector', { r: 6, angle: 60 }).arc).toBeCloseTo(2 * Math.PI, 12);
    expect(out('sector', { r: 6, angle: 60 }).chord).toBeCloseTo(6, 12);
    expect(out('annulus', { R: 5, r: 3 }).area).toBeCloseTo(16 * Math.PI, 12);
    // cerchio come ellisse: il perimetro di Ramanujan è esatto
    expect(out('ellipse', { sa: 2, sb: 2 }).perimeter).toBeCloseTo(4 * Math.PI, 12);
    // ellisse 5×3: perimetro 25,526999 (integrale ellittico)
    expect(out('ellipse', { sa: 5, sb: 3 }).perimeter).toBeCloseTo(25.526999, 5);
    // esagono regolare di lato 4: A = 3√3/2·16, raggio circoscritto = lato
    const hex = out('polygon', { n: 6, l: 4 });
    expect(hex.area).toBeCloseTo(24 * Math.sqrt(3), 10);
    expect(hex.circumradius).toBeCloseTo(4, 12);
  });
});

describe('solidi', () => {
  it('volumi e superfici noti', () => {
    expect(out('cube', { l: 3 })).toMatchObject({ volume: 27, surface: 54 });
    expect(out('box', { a: 5, b: 4, c: 3 })).toMatchObject({ volume: 60, surface: 94 });
    expect(out('cylinder', { r: 3, h: 10 }).volume).toBeCloseTo(90 * Math.PI, 10);
    expect(out('cone', { r: 3, h: 4 }).slant).toBe(5);
    expect(out('cone', { r: 3, h: 4 }).surface).toBeCloseTo(24 * Math.PI, 10);
    expect(out('sphere', { r: 3 }).volume).toBeCloseTo(36 * Math.PI, 10);
    expect(out('pyramid', { l: 6, h: 4 })).toMatchObject({ volume: 48, apothem: 5, surface: 96 });
    expect(out('torus', { R: 5, r: 2 }).volume).toBeCloseTo(40 * Math.PI ** 2, 10);
  });
});

describe('formula inversa', () => {
  it('ritrova la dimensione principale di ogni figura', () => {
    for (const shape of SHAPES) {
      const d = values(shape.id);
      const target = out(shape.id, d)[shape.solid ? 'volume' : 'area']!;
      const r = solveMain(shape, target, { ...d, [shape.main]: null });
      expect(r.ok ? r.value : r.error, shape.id).toBeCloseTo(d[shape.main]!, 9);
    }
  });
  it('rifiuta obiettivi impossibili o mancanti', () => {
    expect(solveMain(shapeById('square'), null, {})).toMatchObject({ error: 'missing' });
    expect(solveMain(shapeById('square'), 0, {})).toMatchObject({ error: 'positive' });
    // toro troppo piccolo per il raggio del tubo: R < r
    expect(solveMain(shapeById('torus'), 1, { r: 2 })).toMatchObject({ error: 'noSolution' });
    expect(solveMain(shapeById('parallelogram'), 10, { h: 5, side: 2 })).toMatchObject({ error: 'noSolution' });
  });
});

describe('controlli', () => {
  it('rifiuta valori mancanti, non positivi e fuori limite', () => {
    expect(compute(shapeById('square'), { l: null })).toMatchObject({ error: 'missing', dim: 'l' });
    expect(compute(shapeById('square'), { l: -1 })).toMatchObject({ error: 'positive' });
    expect(compute(shapeById('square'), { l: 2e9 })).toMatchObject({ error: 'tooBig' });
    expect(compute(shapeById('sector'), { r: 1, angle: 361 })).toMatchObject({ error: 'angle', dim: 'angle' });
    expect(compute(shapeById('polygon'), { n: 2, l: 1 })).toMatchObject({ error: 'sides' });
    expect(compute(shapeById('polygon'), { n: 4.5, l: 1 })).toMatchObject({ error: 'sides' });
    expect(compute(shapeById('annulus'), { R: 2, r: 2 })).toMatchObject({ error: 'ring' });
    expect(compute(shapeById('torus'), { R: 1, r: 2 })).toMatchObject({ error: 'torus' });
    expect(compute(shapeById('parallelogram'), { base: 1, h: 5, side: 4 })).toMatchObject({ error: 'slantSide' });
  });
});
