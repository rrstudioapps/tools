// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { SECTIONS, resistivity, voltageDrop, type Line } from './wire-voltage-drop';

const BASE: Line = {
  system: 'dc', material: 'cu', length: 10, current: 10, voltage: 12, section: 2.5, temperature: 20, cosPhi: 1, reactance: 0.08, maxDropPct: 3,
};

describe('resistività', () => {
  it('rame e alluminio a 20 °C secondo IEC 60028 e IEC 60889', () => {
    expect(resistivity('cu', 20)).toBeCloseTo(0.017241, 6);
    expect(resistivity('al', 20)).toBeCloseTo(0.028264, 6);
  });
  it('cresce con la temperatura', () => {
    expect(resistivity('cu', 70)).toBeCloseTo(0.017241 * 1.1965, 6);
  });
});

describe('voltageDrop', () => {
  it('DC: andata e ritorno', () => {
    const r = voltageDrop(BASE);
    expect(r.resistance).toBeCloseTo(0.068966, 6);
    expect(r.dropV).toBeCloseTo(1.37931, 5);
    expect(r.dropPct).toBeCloseTo(11.4943, 4);
    expect(r.endV).toBeCloseTo(10.62069, 5);
    expect(r.lossW).toBeCloseTo(13.7931, 4);
  });
  it('DC ignora cos φ e reattanza', () => {
    expect(voltageDrop({ ...BASE, cosPhi: 0.5, reactance: 1 }).dropV).toBeCloseTo(voltageDrop(BASE).dropV, 10);
  });
  it('monofase con reattanza', () => {
    const r = voltageDrop({ ...BASE, system: 'single', voltage: 230, cosPhi: 0.8 });
    // 2·10·10·(0,0068966·0,8 + 0,00008·0,6)
    expect(r.dropV).toBeCloseTo(1.113, 3);
  });
  it('trifase: √3 e tre conduttori per le perdite', () => {
    const r = voltageDrop({ ...BASE, system: 'three', voltage: 400 });
    expect(r.dropV).toBeCloseTo(Math.sqrt(3) * 100 * (1 / 58 / 2.5), 8);
    expect(r.lossW).toBeCloseTo(3 * 100 * r.resistance, 8);
  });
  it('sezione minima e commerciale', () => {
    const r = voltageDrop(BASE);
    expect(r.minSection).toBeCloseTo(9.5785, 3);
    expect(r.standardSection).toBe(10);
    expect(voltageDrop({ ...BASE, section: r.minSection! }).dropPct).toBeCloseTo(3, 8);
  });
  it('una minima uguale a una sezione commerciale non passa alla successiva', () => {
    const maxDropPct = voltageDrop({ ...BASE, section: 4 }).dropPct;
    expect(voltageDrop({ ...BASE, maxDropPct }).standardSection).toBe(4);
  });
  it('oltre l’elenco delle sezioni', () => {
    const r = voltageDrop({ ...BASE, length: 1000, current: 500 });
    expect(r.minSection!).toBeGreaterThan(SECTIONS[SECTIONS.length - 1]);
    expect(r.standardSection).toBeNull();
  });
  it('la sola reattanza supera la caduta ammessa', () => {
    const r = voltageDrop({ ...BASE, system: 'single', voltage: 12, length: 1000, current: 100, cosPhi: 0.5, reactance: 0.1 });
    expect(r.minSection).toBeNull();
    expect(r.standardSection).toBeNull();
  });
});
