// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { LED_PRESETS, computeLed, maxInSeries, type LedInput } from './led-resistor';

const base: LedInput = { supply: 12, forward: 2, current: 0.02, series: 3, parallel: 1 };
const run = (over: Partial<LedInput> = {}, s: 'E12' | 'E24' = 'E24') => computeLed({ ...base, ...over }, s);
const ok = (over: Partial<LedInput> = {}, s: 'E12' | 'E24' = 'E24') => {
  const r = run(over, s);
  if (!r.ok) throw new Error(r.error);
  return r.result;
};
const error = (over: Partial<LedInput>) => {
  const r = run(over);
  return r.ok ? '' : r.error;
};

describe('led-resistor', () => {
  it('12 V, tre LED rossi a 20 mA: 300 Ω (E24) o 330 Ω (E12)', () => {
    const r = ok();
    expect(r.drop).toBe(6);
    expect(r.exact).toBe(300);
    expect(r.e24).toBe(300);
    expect(r.e12).toBe(330);
    expect(r.current).toBeCloseTo(0.02, 10);
    expect(r.power).toBeCloseTo(0.12, 10);
    expect(r.rating).toBe(0.25);
  });

  it('colori IEC 60062: 330 Ω = arancione arancione marrone oro, 150 Ω = marrone verde marrone oro', () => {
    expect(ok({}, 'E12').bands).toEqual(['orange', 'orange', 'brown', 'gold']);
    expect(ok({ supply: 5, series: 1 }).bands).toEqual(['brown', 'green', 'brown', 'gold']);
  });

  it('arrotonda sempre per eccesso: la corrente non supera quella richiesta', () => {
    const r = ok({ supply: 9, series: 1 });
    expect(r.exact).toBe(350);
    expect(r.standard).toBe(360);
    expect(r.current).toBeLessThan(0.02);
  });

  it('rami in parallelo: corrente e potenza totali si moltiplicano, la resistenza no', () => {
    const one = ok();
    const four = ok({ parallel: 4 });
    expect(four.standard).toBe(one.standard);
    expect(four.totalCurrent).toBeCloseTo(0.08, 10);
    expect(four.totalPower).toBeCloseTo(0.96, 10);
    expect(four.efficiency).toBe(0.5);
  });

  it('segnala il margine basso senza errori di virgola mobile', () => {
    const r = ok({ supply: 10, forward: LED_PRESETS.white, series: 3 });
    expect(r.drop).toBe(0.4);
    expect(r.lowMargin).toBe(true);
    expect(ok().lowMargin).toBe(false);
  });

  it('nessuna potenza nominale oltre 10 W', () => {
    expect(ok({ supply: 100, current: 0.2, series: 1 }).rating).toBeNull();
  });

  it('tensione insufficiente o uguale a quella dei LED', () => {
    expect(error({ supply: 6 })).toBe('voltage');
    expect(error({ supply: 5 })).toBe('voltage');
    expect(maxInSeries(12, 2)).toBe(5);
    expect(maxInSeries(12, 3.2)).toBe(3);
    expect(maxInSeries(1.5, 2)).toBe(0);
    expect(maxInSeries(NaN, 2)).toBe(0);
  });

  it('rifiuta i valori fuori dai limiti', () => {
    expect(error({ supply: 0 })).toBe('supply');
    expect(error({ supply: 1001 })).toBe('supply');
    expect(error({ forward: NaN })).toBe('forward');
    expect(error({ current: -1 })).toBe('current');
    expect(error({ current: 6 })).toBe('current');
    expect(error({ series: 1.5 })).toBe('series');
    expect(error({ parallel: 0 })).toBe('parallel');
    expect(error({ parallel: 101 })).toBe('parallel');
  });

  it('valore di resistenza fuori dalle serie', () => {
    expect(error({ supply: 2.0000001, forward: 2, series: 1, current: 5 })).toBe('range');
  });
});
