// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { capacity, flightClass, flightLimitMah, recharges, runtime, splitHours } from './battery-runtime';

describe('battery-runtime', () => {
  it('converte mAh e Wh con la tensione: 10000 mAh a 3,7 V = 37 Wh', () => {
    expect(capacity(10000, 'mah', 3.7)).toEqual({ mah: 10000, wh: 37 });
    expect(capacity(37, 'wh', 3.7)).toEqual({ mah: 10000, wh: 37 });
  });

  it('rifiuta capacità e tensione non valide', () => {
    expect(capacity(0, 'mah', 3.7)).toBeNull();
    expect(capacity(100, 'mah', 0)).toBeNull();
    expect(capacity(NaN, 'wh', 12)).toBeNull();
    expect(capacity(100, 'mah', 1001)).toBeNull();
    expect(capacity(1e8, 'mah', 3.7)).toBeNull();
  });

  it('soglie IATA: fino a 100 Wh libere, fino a 160 con approvazione, oltre vietate', () => {
    expect(flightClass(100)).toBe('free');
    expect(flightClass(100.01)).toBe('approval');
    expect(flightClass(160)).toBe('approval');
    expect(flightClass(160.01)).toBe('forbidden');
    expect(flightLimitMah(3.7)).toBe(27027);
    expect(flightLimitMah(5)).toBe(20000);
  });

  it('durata con efficienza e quota utilizzabile', () => {
    const r = runtime(37, 3.7, 5, 'w', 85, 100)!;
    expect(r.usedWh).toBe(31.45);
    expect(r.hours).toBeCloseTo(6.29, 10);
    expect(runtime(37, 3.7, 5, 'w', 100, 50)!.hours).toBeCloseTo(3.7, 10);
  });

  it('carico in mA alla tensione della batteria: 2000 mAh a 100 mA = 20 h', () => {
    const c = capacity(2000, 'mah', 3.7)!;
    const r = runtime(c.wh, 3.7, 100, 'ma', 100, 100)!;
    expect(r.watts).toBe(0.37);
    expect(r.hours).toBeCloseTo(20, 10);
  });

  it('rifiuta carico e percentuali non validi', () => {
    expect(runtime(37, 3.7, 0, 'w', 85, 100)).toBeNull();
    expect(runtime(37, 3.7, 5, 'w', 0, 100)).toBeNull();
    expect(runtime(37, 3.7, 5, 'w', 101, 100)).toBeNull();
    expect(runtime(37, 3.7, 5, 'w', 85, NaN)).toBeNull();
  });

  it('ricariche di una powerbank', () => {
    const r = recharges(37, 4000, 3.85, 70)!;
    expect(r.usedWh).toBe(25.9);
    expect(r.charges).toBeCloseTo(25.9 / 15.4, 10);
    expect(Math.round(r.deviceMah)).toBe(6727);
    expect(recharges(37, 0, 3.85, 70)).toBeNull();
    expect(recharges(37, 4000, 3.85, 120)).toBeNull();
  });

  it('scompone le ore, con i giorni da 48 ore in su', () => {
    expect(splitHours(6.29)).toEqual({ days: 0, hours: 6, minutes: 17 });
    expect(splitHours(47.5)).toEqual({ days: 0, hours: 47, minutes: 30 });
    expect(splitHours(50)).toEqual({ days: 2, hours: 2, minutes: 0 });
    expect(splitHours(0.999999)).toEqual({ days: 0, hours: 1, minutes: 0 });
  });
});
