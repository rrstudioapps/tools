// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { bags, DIMS, mix, SHAPES, volume } from './concrete-calculator';

describe('volume', () => {
  it('calcola le forme a base rettangolare', () => {
    expect(volume('slab', { length: 4, width: 3, thickness: 10 })).toBeCloseTo(1.2, 9);
    expect(volume('footing', { length: 1, width: 1, depth: 50 })).toBeCloseTo(0.5, 9);
    expect(volume('column', { sideA: 30, sideB: 30, height: 3 })).toBeCloseTo(0.27, 9);
    expect(volume('wall', { length: 5, height: 2, thickness: 20 })).toBeCloseTo(2, 9);
  });
  it('calcola il cilindro dal diametro', () => {
    expect(volume('cylinder', { diameter: 200, height: 1 })).toBeCloseTo(Math.PI, 9);
  });
  it('calcola la gradinata piena come somma dei blocchi', () => {
    // 3 gradini 17×30 cm larghi 1 m: (1 + 2 + 3) × 0,051 m³
    expect(volume('steps', { steps: 3, rise: 17, tread: 30, width: 1 })).toBeCloseTo(0.306, 9);
    expect(volume('steps', { steps: 1, rise: 20, tread: 30, width: 2 })).toBeCloseTo(0.12, 9);
  });
  it('ha misure per ogni forma', () => {
    for (const s of SHAPES) expect(DIMS[s].length).toBeGreaterThan(1);
  });
});

describe('sacchi', () => {
  it('arrotonda al sacco intero senza aggiungerne per il rumore', () => {
    expect(bags(1.2, 12)).toBe(100);
    expect(bags(0.1 + 0.2, 100)).toBe(3);
    expect(bags(1.201, 12)).toBe(101);
  });
});

describe('dosi', () => {
  it('ripartisce il volume secco secondo le parti', () => {
    const r = mix(1, { cement: 1, sand: 2, gravel: 3, dryFactor: 1.5, cementDensity: 1400 });
    expect(r.cement).toBeCloseTo(0.25, 9);
    expect(r.sand).toBeCloseTo(0.5, 9);
    expect(r.gravel).toBeCloseTo(0.75, 9);
    expect(r.cementKg).toBeCloseTo(350, 9);
  });
  it('accetta una miscela senza ghiaia (malta)', () => {
    expect(mix(1, { cement: 1, sand: 3, gravel: 0, dryFactor: 1, cementDensity: 1400 }).gravel).toBe(0);
  });
});
