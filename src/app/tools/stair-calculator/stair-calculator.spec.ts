// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { alternatives, autoRisers, drawing, stair } from './stair-calculator';

describe('scala', () => {
  it('ricava il numero di alzate', () => {
    expect(autoRisers(280, 17)).toBe(16);
    expect(autoRisers(30, 25)).toBe(2);
    expect(autoRisers(100_000, 10)).toBe(100);
  });
  it('applica la regola 2a + p = 63', () => {
    const s = stair(272, 16)!;
    expect(s.rise).toBeCloseTo(17, 9);
    expect(s.tread).toBeCloseTo(29, 9);
    expect(s.treads).toBe(15);
    expect(s.run).toBeCloseTo(435, 9);
    expect(s.sum).toBeCloseTo(63, 9);
    expect(s.angle).toBeCloseTo(30.379, 3);
    expect(s.slope).toBeCloseTo(15 * Math.hypot(17, 29), 9);
    expect(s.comfortable).toBe(true);
    expect(s.fits).toBe(true);
  });
  it('accorcia la pedata calcolata se lo spazio è poco', () => {
    const s = stair(272, 16, { maxRun: 375 })!;
    expect(s.tread).toBeCloseTo(25, 9);
    expect(s.comfortable).toBe(false);
    expect(s.fits).toBe(true);
  });
  it('rispetta la pedata scelta e segnala che non ci sta', () => {
    const s = stair(272, 16, { tread: 30, maxRun: 400 })!;
    expect(s.tread).toBe(30);
    expect(s.sum).toBeCloseTo(64, 9);
    expect(s.comfortable).toBe(true);
    expect(s.fits).toBe(false);
  });
  it('rifiuta alzate che non lasciano pedata', () => {
    expect(stair(280, 8)).toBeNull();
  });
});

describe('alternative', () => {
  it('propone i numeri di alzate vicini e salta quelli impossibili', () => {
    expect(alternatives(272, 16).map((s) => s.risers)).toEqual([13, 14, 15, 16, 17, 18, 19]);
    expect(alternatives(272, 3).map((s) => s.risers)).toEqual([]);
    expect(alternatives(34, 2).map((s) => s.risers)).toEqual([2, 3, 4, 5]);
  });
});

describe('disegno', () => {
  it('disegna il profilo in scala', () => {
    const d = drawing(stair(34, 2, { tread: 30 })!);
    expect(d.profile).toBe('0,34 0,17 30,17 30,0 30,34');
    expect(d.floor.y).toBe(0);
    expect(d.ground.y).toBe(34);
  });
});
