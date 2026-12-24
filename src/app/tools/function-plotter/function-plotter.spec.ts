// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  buildPlot, compile, findIntersections, findRoots, fitY, moveView, sample, table, ticks, toSvg, validView,
  type Fn, type View,
} from './function-plotter';

const VIEW: View = { xmin: -10, xmax: 10, ymin: -10, ymax: 10 };

function fn(expr: string, angle: 'rad' | 'deg' = 'rad'): Fn {
  const c = compile(expr, angle);
  if (!c.ok) throw new Error(c.error);
  return c.f;
}

const error = (expr: string) => {
  const c = compile(expr, 'rad');
  return c.ok ? null : c.error;
};

describe('function-plotter', () => {
  it('compila con la x, la moltiplicazione implicita e il prefisso y=', () => {
    expect(fn('y = 2x^2 - 3')(3)).toBe(15);
    expect(fn('f(x)=x(x+1)')(2)).toBe(6);
    expect(fn('exp(x)')(0)).toBe(1);
    expect(fn('-x^2')(3)).toBe(-9);
    expect(fn('sin(x)', 'deg')(30)).toBe(0.5);
    expect(fn('ln(x)')(-1)).toBeNaN();
    expect(fn('1/x')(0)).toBeNaN();
  });

  it('segnala gli errori di scrittura', () => {
    expect(error('')).toBe('empty');
    expect(error('x+')).toBe('syntax');
    expect(error('(x+1')).toBe('parens');
    expect(error('foo(x)')).toBe('unknown');
    expect(error('ans+1')).toBe('unknown');
    expect(error('ln(x-1)+')).toBe('syntax');
    expect(error('x+'.repeat(31) + '1')).toBe('tooLong');
    expect(error('x'.repeat(61))).toBe('tooLong');
  });

  it('non collega asintoti e salti, ma tiene intere le curve ripide', () => {
    expect(sample(fn('1/x'), VIEW)).toHaveLength(2);
    expect(sample(fn('tan(x)'), { ...VIEW, xmin: -4, xmax: 4 })).toHaveLength(3);
    expect(sample(fn('floor(x)'), { ...VIEW, xmin: -2.5, xmax: 2.5 })).toHaveLength(6);
    expect(sample(fn('1000x'), VIEW)).toHaveLength(1);
    expect(sample(fn('cbrt(x)'), VIEW)).toHaveLength(1);
  });

  it('arriva fino al bordo del dominio', () => {
    const [line] = sample(fn('sqrt(x-0,305)'), VIEW);
    expect(line[0].x).toBeCloseTo(0.305, 9);
    expect(line[0].y).toBeLessThan(1e-4);
    expect(sample(fn('sqrt(-1-x^2)'), VIEW)).toEqual([]);
  });

  it('trova gli zeri, anche tangenti e sul bordo', () => {
    expect(findRoots(fn('x^2-4'), -10, 10).xs).toEqual([-2, 2]);
    const s = findRoots(fn('sin(x)'), -4, 4).xs;
    expect(s).toHaveLength(3);
    expect(s[0]).toBeCloseTo(-Math.PI, 10);
    expect(s[1]).toBe(0);
    const t = findRoots(fn('(x-1,2345)^2'), -10, 10).xs;
    expect(t).toHaveLength(1);
    expect(t[0]).toBeCloseTo(1.2345, 5);
    expect(findRoots(fn('sqrt(x-0,305)'), -10, 10).xs[0]).toBeCloseTo(0.305, 8);
  });

  it('non scambia i poli per zeri', () => {
    expect(findRoots(fn('1/x'), -10, 10.001).xs).toEqual([]);
    expect(findRoots(fn('tan(x)'), 1, 2).xs).toEqual([]);
    expect(findRoots(fn('x^2+1'), -10, 10).xs).toEqual([]);
  });

  it('limita gli zeri e riconosce i tratti nulli', () => {
    const many = findRoots(fn('sin(x)'), -200, 200);
    expect(many.xs).toHaveLength(50);
    expect(many.more).toBe(true);
    expect(findRoots(fn('0'), -1, 1)).toEqual({ xs: [], flat: true, more: false });
  });

  it('calcola le intersezioni', () => {
    const r = findIntersections(fn('x^2'), fn('2x+3'), -10, 10);
    expect(r.points.map((p) => [Math.round(p.x * 1e9) / 1e9, Math.round(p.y * 1e9) / 1e9])).toEqual([[-1, 1], [3, 9]]);
    const same = findIntersections(fn('sin(x)^2+cos(x)^2'), fn('1'), -10, 10);
    expect(same.flat).toBe(true);
    expect(same.points).toEqual([]);
  });

  it('zoom, spostamento e adattamento', () => {
    expect(moveView(VIEW, 0.5)).toEqual({ xmin: -5, xmax: 5, ymin: -5, ymax: 5 });
    expect(moveView(VIEW, 1, 0.25)).toEqual({ xmin: -5, xmax: 15, ymin: -10, ymax: 10 });
    expect(moveView(VIEW, 1e12)).toEqual(VIEW);
    expect(validView({ ...VIEW, xmax: -10 })).toBe(false);
    const f = fitY([fn('x^2')], VIEW);
    expect(f.ymin).toBeLessThan(1);
    expect(f.ymax).toBeGreaterThan(90);
    expect(fitY([fn('5')], VIEW).ymin).toBeCloseTo(3.8, 9);
  });

  it('tabella', () => {
    expect(table([fn('x^2')], 0, 1, 0.5)).toEqual([
      { x: 0, ys: [0] },
      { x: 0.5, ys: [0.25] },
      { x: 1, ys: [1] },
    ]);
    expect(table([], 0, 0.3, 0.1)).toHaveLength(4);
    expect(table([], 0, 1000, 1)).toBeNull();
    expect(table([], 1, 0, 1)).toBeNull();
    expect(table([], 0, 1, 0)).toBeNull();
  });

  it('griglia e SVG', () => {
    expect(ticks(-10, 10)).toEqual([-10, -5, 0, 5, 10]);
    expect(ticks(0, 1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    const plot = buildPlot([{ index: 1, lines: sample(fn('1/x'), VIEW) }], [0], [], VIEW, String);
    expect(plot.axisX).toBe(200);
    expect(plot.axisY).toBe(300);
    const svg = toSvg(plot, [{ index: 1, text: 'f<1>' }]);
    expect(svg).toContain('stroke-dasharray="10 6"');
    expect(svg).toContain('f&lt;1&gt;');
    expect(svg).not.toContain('NaN');
  });
});
