// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULT_BOUNCE, DEFAULT_SPRING, KEYWORDS, PRESETS, bezierAt, bezierCss, bouncePoints, dampingRatio, linearAt, linearCss, num, parseBezier,
  simplify, springAt, springDuration, springPoints,
} from './css-easing-generator';

describe('cubic-bezier', () => {
  it('usa i valori della specifica per le parole chiave', () => {
    expect(bezierCss(KEYWORDS['ease'])).toBe('cubic-bezier(0.25, 0.1, 0.25, 1)');
    expect(bezierCss(KEYWORDS['ease-in-out'])).toBe('cubic-bezier(0.42, 0, 0.58, 1)');
  });

  it('calcola l’avanzamento', () => {
    expect(bezierAt(KEYWORDS['linear'], 0.3)).toBeCloseTo(0.3, 8);
    expect(bezierAt(KEYWORDS['ease'], 0.5)).toBeCloseTo(0.8024, 4);
    expect(bezierAt(KEYWORDS['ease-in-out'], 0.5)).toBeCloseTo(0.5, 8);
    expect(bezierAt(KEYWORDS['ease'], -1)).toBe(0);
    expect(bezierAt(KEYWORDS['ease'], 2)).toBe(1);
  });

  it('legge funzione, numeri e parole chiave', () => {
    expect(parseBezier('cubic-bezier(0.1, -0.5, .9, 1.5);')).toEqual({ x1: 0.1, y1: -0.5, x2: 0.9, y2: 1.5 });
    expect(parseBezier(' 0,0,1,1 ')).toEqual(KEYWORDS['linear']);
    expect(parseBezier('Ease-Out')).toEqual(KEYWORDS['ease-out']);
  });

  it('rifiuta i valori non validi', () => {
    for (const bad of ['', 'ciao', 'cubic-bezier(1.1,0,0,1)', 'cubic-bezier(0,0,-0.1,1)', '0,0,1', '0,9,0,1,1', '0,a,1,1', '0,4,1,1', 'constructor']) {
      expect(parseBezier(bad), bad).toBeNull();
    }
  });

  it('ha preset tutti rileggibili', () => {
    for (const p of PRESETS) expect(parseBezier(bezierCss(p.curve)), p.id).toEqual(p.curve);
  });

  it('scrive i numeri senza -0 né zeri finali', () => {
    expect(num(-0.0001)).toBe('0');
    expect(num(1.5)).toBe('1.5');
  });
});

describe('molla', () => {
  it('supera il bersaglio quanto dice la formula dello smorzamento', () => {
    const z = dampingRatio(DEFAULT_SPRING);
    const wd = Math.sqrt(180) * Math.sqrt(1 - z * z);
    const overshoot = Math.exp((-z * Math.PI) / Math.sqrt(1 - z * z));
    expect(springAt(DEFAULT_SPRING, Math.PI / wd)).toBeCloseTo(1 + overshoot, 8);
  });

  it('con smorzamento critico o forte non oltrepassa 1', () => {
    for (const damping of [20, 60]) {
      const s = { stiffness: 100, damping, mass: 1 };
      const d = springDuration(s);
      for (let i = 0; i <= 100; i++) expect(springAt(s, (d * i) / 100)).toBeLessThanOrEqual(1);
      expect(1 - springAt(s, d)).toBeCloseTo(0.001, 6);
    }
    expect(springAt({ stiffness: 100, damping: 20, mass: 1 }, 0)).toBe(0);
    expect(springAt({ stiffness: 100, damping: 60, mass: 1 }, 0)).toBeCloseTo(0, 12);
  });

  it('dà punti da 0 a 1 che seguono la curva', () => {
    const pts = springPoints(DEFAULT_SPRING);
    const d = springDuration(DEFAULT_SPRING);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts[pts.length - 1]).toEqual({ x: 1, y: 1 });
    expect(pts.length).toBeLessThan(120);
    for (let i = 0; i < 100; i++) expect(Math.abs(linearAt(pts, i / 100) - springAt(DEFAULT_SPRING, (d * i) / 100))).toBeLessThan(0.006);
  });
});

describe('rimbalzo', () => {
  it('tocca 1 a ogni urto e l’altezza cala col quadrato dell’elasticità', () => {
    const pts = bouncePoints({ bounces: 2, elasticity: 0.5 });
    // tratti: 1, 1, 0.5 (totale 2.5)
    for (const x of [0.4, 0.8]) expect(linearAt(pts, x)).toBeCloseTo(1, 6);
    expect(linearAt(pts, 0.6)).toBeCloseTo(0.75, 2);
    expect(linearAt(pts, 0.9)).toBeCloseTo(0.9375, 2);
  });

  it('ha posizioni non decrescenti anche ai limiti', () => {
    const pts = bouncePoints({ bounces: 8, elasticity: 0.1 });
    expect(pts.every((p, i) => i === 0 || p.x >= pts[i - 1].x)).toBe(true);
    expect(pts[pts.length - 1]).toEqual({ x: 1, y: 1 });
    expect(bouncePoints(DEFAULT_BOUNCE).length).toBeGreaterThan(8);
  });
});

describe('linear()', () => {
  it('lascia implicite le percentuali agli estremi', () => {
    expect(linearCss([{ x: 0, y: 0 }, { x: 0.5, y: 0.25 }, { x: 1, y: 1 }])).toBe('linear(0, 0.25 50%, 1)');
  });

  it('semplifica i punti allineati', () => {
    const line = Array.from({ length: 11 }, (_, i) => ({ x: i / 10, y: i / 10 }));
    expect(simplify(line, 0.001)).toEqual([line[0], line[10]]);
    expect(simplify(line.slice(0, 2), 0.001)).toHaveLength(2);
  });
});
