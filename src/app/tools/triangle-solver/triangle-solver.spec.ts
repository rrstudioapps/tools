// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { drawing, solveTriangle, type Triangle } from './triangle-solver';

function sols(...args: Parameters<typeof solveTriangle>): Triangle[] {
  const r = solveTriangle(...args);
  if (!r.ok) throw new Error(r.error);
  return r.solutions;
}

const err = (...args: Parameters<typeof solveTriangle>) => {
  const r = solveTriangle(...args);
  return r.ok ? null : r.error;
};

describe('triangle-solver', () => {
  it('SSS: terna 3-4-5', () => {
    const [t] = sols('sss', [3, 4, 5]);
    expect(t.area).toBeCloseTo(6, 12);
    expect(t.C).toBeCloseTo(90, 10);
    expect(t.A).toBeCloseTo(36.8698976458, 8);
    expect(t.hc).toBeCloseTo(2.4, 12);
    expect(t.r).toBeCloseTo(1, 12);
    expect(t.R).toBeCloseTo(2.5, 12);
    expect(t.mc).toBeCloseTo(2.5, 12);
    expect([t.sides, t.angles]).toEqual(['scalene', 'right']);
  });

  it('SSS: equilatero e disuguaglianza triangolare', () => {
    const [t] = sols('sss', [2, 2, 2]);
    expect(t.A).toBeCloseTo(60, 10);
    expect(t.area).toBeCloseTo(Math.sqrt(3), 12);
    expect([t.sides, t.angles]).toEqual(['equilateral', 'acute']);
    expect(err('sss', [1, 2, 3])).toBe('inequality');
    expect(err('sss', [1, 1, 5])).toBe('inequality');
  });

  it('SSS: triangolo quasi piatto', () => {
    const [t] = sols('sss', [1, 1, 1.999999]);
    expect(t.A + t.B + t.C).toBeCloseTo(180, 8);
    expect(t.area).toBeGreaterThan(0);
  });

  it('SAS', () => {
    const [t] = sols('sas', [3, 4, 90]);
    expect(t.c).toBeCloseTo(5, 12);
    expect(t.B).toBeCloseTo(53.130102354156, 9);
    const [o] = sols('sas', [1, 1, 120]);
    expect(o.c).toBeCloseTo(Math.sqrt(3), 12);
    expect([o.sides, o.angles]).toEqual(['isosceles', 'obtuse']);
  });

  it('ASA e AAS', () => {
    const [t] = sols('asa', [30, 60, 2]);
    expect(t.C).toBeCloseTo(90, 10);
    expect(t.a).toBeCloseTo(1, 12);
    expect(t.b).toBeCloseTo(Math.sqrt(3), 12);
    const [u] = sols('aas', [30, 60, 1]);
    expect(u.c).toBeCloseTo(2, 12);
    expect(err('asa', [100, 80, 1])).toBe('angleSum');
    expect(err('aas', [120, 90, 1])).toBe('angleSum');
  });

  it('SSA: due soluzioni', () => {
    const two = sols('ssa', [6, 10, 30]);
    expect(two).toHaveLength(2);
    expect(two[0].B).toBeCloseTo(56.4426902381, 8);
    expect(two[1].B).toBeCloseTo(123.5573097619, 8);
    expect(two[0].c).toBeCloseTo(5 * Math.sqrt(3) + Math.sqrt(11), 10);
    expect(two[1].c).toBeCloseTo(5 * Math.sqrt(3) - Math.sqrt(11), 10);
  });

  it('SSA: una sola soluzione o nessuna', () => {
    const right = sols('ssa', [5, 10, 30]);
    expect(right).toHaveLength(1);
    expect(right[0].B).toBe(90);
    expect(sols('ssa', [12, 10, 30])).toHaveLength(1);
    expect(sols('ssa', [10, 10, 30])).toHaveLength(1);
    expect(sols('ssa', [10, 6, 120])).toHaveLength(1);
    expect(err('ssa', [4, 10, 30])).toBe('none');
    expect(err('ssa', [6, 10, 120])).toBe('none');
    expect(err('ssa', [10, 10, 90])).toBe('none');
  });

  it('valori fuori dai limiti', () => {
    expect(err('sss', [0, 1, 1])).toBe('side');
    expect(err('sss', [-1, 1, 1])).toBe('side');
    expect(err('sss', [NaN, 1, 1])).toBe('side');
    expect(err('sss', [1e13, 1e13, 1e13])).toBe('side');
    expect(err('sas', [1, 1, 180])).toBe('angle');
    expect(err('asa', [0, 1, 1])).toBe('angle');
  });

  it('il disegno sta nel riquadro, anche se ottusangolo', () => {
    const d = drawing(sols('sas', [10, 1, 150])[0]);
    for (const p of d.points.split(' ')) {
      const [x, y] = p.split(',').map(Number);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(320);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(240);
    }
    expect(d.vertices.map((v) => v.name)).toEqual(['A', 'B', 'C']);
  });
});
