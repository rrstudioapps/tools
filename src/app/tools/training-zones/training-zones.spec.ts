// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { brzycki, computeRm, computeZones, epley, loadTable, maxHrFromAge, type HrInput } from './training-zones';

const base: HrInput = { age: 40, maxHr: null, restHr: null, formula: 'tanaka', method: 'max' };

describe('training-zones: frequenza cardiaca', () => {
  it('stima la massima con Tanaka e con 220 meno età', () => {
    expect(maxHrFromAge(40, 'tanaka')).toBe(180);
    expect(maxHrFromAge(40, 'fox')).toBe(180);
    expect(maxHrFromAge(20, 'tanaka')).toBe(194);
    expect(maxHrFromAge(20, 'fox')).toBe(200);
  });

  it('calcola le cinque zone in percentuale della massima', () => {
    const r = computeZones(base);
    expect(r?.ok).toBe(true);
    if (!r?.ok) return;
    expect(r.zones.map((z) => [z.from, z.to])).toEqual([[90, 108], [108, 126], [126, 144], [144, 162], [162, 180]]);
    expect(r.measured).toBe(false);
  });

  it('applica Karvonen sulla riserva cardiaca', () => {
    const r = computeZones({ ...base, restHr: 60, method: 'karvonen' });
    if (!r?.ok) throw new Error('attese zone');
    expect(r.zones[2]).toMatchObject({ lowPct: 70, highPct: 80, from: 144, to: 156 });
    expect(r.zones[4].to).toBe(180);
  });

  it('la massima misurata prevale sull\'età', () => {
    const r = computeZones({ ...base, age: null, maxHr: 200 });
    if (!r?.ok) throw new Error('attese zone');
    expect(r.maxHr).toBe(200);
    expect(r.measured).toBe(true);
    expect(r.zones[0].from).toBe(100);
  });

  it('distingue campi vuoti ed errori', () => {
    expect(computeZones({ ...base, age: null })).toBeNull();
    expect(computeZones({ ...base, age: 5 })).toEqual({ ok: false, error: 'age' });
    expect(computeZones({ ...base, age: NaN })).toEqual({ ok: false, error: 'age' });
    expect(computeZones({ ...base, maxHr: 300 })).toEqual({ ok: false, error: 'max' });
    expect(computeZones({ ...base, method: 'karvonen' })).toEqual({ ok: false, error: 'restMissing' });
    expect(computeZones({ ...base, method: 'karvonen', restHr: 20 })).toEqual({ ok: false, error: 'rest' });
    expect(computeZones({ ...base, method: 'karvonen', maxHr: 100, restHr: 110 })).toEqual({ ok: false, error: 'restHigh' });
  });
});

describe('training-zones: massimale', () => {
  it('Epley e Brzycki coincidono a 10 ripetizioni', () => {
    expect(epley(100, 10)).toBeCloseTo(133.333, 3);
    expect(brzycki(100, 10)).toBeCloseTo(133.333, 3);
  });

  it('valori noti a 5 ripetizioni', () => {
    expect(epley(100, 5)).toBeCloseTo(116.667, 3);
    expect(brzycki(100, 5)).toBeCloseTo(112.5, 6);
  });

  it('con una ripetizione il massimale è il peso', () => {
    expect(epley(80, 1)).toBe(80);
    expect(brzycki(80, 1)).toBe(80);
  });

  it('sceglie la formula richiesta', () => {
    const avg = computeRm(100, 5, 'avg');
    const e = computeRm(100, 5, 'epley');
    if (!avg?.ok || !e?.ok) throw new Error('atteso risultato');
    expect(avg.chosen).toBeCloseTo((116.6667 + 112.5) / 2, 3);
    expect(e.chosen).toBe(e.epley);
  });

  it('valida peso e ripetizioni', () => {
    expect(computeRm(null, null, 'avg')).toBeNull();
    expect(computeRm(100, null, 'avg')).toBeNull();
    expect(computeRm(0, 5, 'avg')).toEqual({ ok: false, error: 'weight' });
    expect(computeRm(1001, 5, 'avg')).toEqual({ ok: false, error: 'weight' });
    expect(computeRm(NaN, 5, 'avg')).toEqual({ ok: false, error: 'weight' });
    expect(computeRm(100, 16, 'avg')).toEqual({ ok: false, error: 'reps' });
    expect(computeRm(100, 2.5, 'avg')).toEqual({ ok: false, error: 'reps' });
  });

  it('arrotonda i carichi al passo scelto', () => {
    const t = loadTable(110, 2.5);
    expect(t).toHaveLength(11);
    expect(t[0]).toMatchObject({ pct: 100, rounded: 110 });
    expect(t.find((l) => l.pct === 75)?.rounded).toBe(82.5);
    expect(t.find((l) => l.pct === 50)?.rounded).toBe(55);
  });
});
