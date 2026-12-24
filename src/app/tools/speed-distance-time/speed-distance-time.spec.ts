// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { arrival, formatClock, formatPace, fromMs, parseSpeed, parseTime, toMs, trip } from './speed-distance-time';

describe('unità', () => {
  it('converte con le definizioni esatte', () => {
    expect(toMs(36, 'kmh')).toBeCloseTo(10, 9);
    expect(toMs(1, 'mph')).toBeCloseTo(0.44704, 9);
    expect(toMs(3600, 'kn')).toBeCloseTo(1852, 9);
    expect(toMs(5, 'minkm')).toBeCloseTo(1000 / 300, 9);
    expect(fromMs(10, 'kmh')).toBeCloseTo(36, 9);
    expect(fromMs(1000 / 300, 'minkm')).toBeCloseTo(5, 9);
  });
  it('legge velocità e passo', () => {
    expect(parseSpeed('90', 'kmh', 'it')).toBeCloseTo(25, 9);
    expect(parseSpeed('5:30', 'minkm', 'it')).toBeCloseTo(1000 / 330, 9);
    expect(parseSpeed('5,5', 'minkm', 'it')).toBeCloseTo(1000 / 330, 9);
    expect(parseSpeed('5:75', 'minkm', 'it')).toBeNull();
    expect(parseSpeed('5:30', 'kmh', 'it')).toBeNull();
    expect(parseSpeed('0', 'kmh', 'it')).toBeNull();
  });
});

describe('tempi', () => {
  it('somma ore, minuti e secondi e rifiuta valori negativi o nulli', () => {
    expect(parseTime('1', '30', '', 'it')).toBe(5400);
    expect(parseTime('1,5', '', '', 'it')).toBe(5400);
    expect(parseTime('', '90', '30', 'en')).toBe(5430);
    expect(parseTime('', '', '', 'it')).toBeNull();
    expect(parseTime('1', '-5', '', 'it')).toBeNull();
  });
  it('scrive durate e passi senza arrivare a 60 secondi', () => {
    expect(formatClock(3909)).toBe('1:05:09');
    expect(formatClock(59.6)).toBe('0:01:00');
    expect(formatPace(5.999)).toBe('6:00');
  });
  it('calcola l\'ora di arrivo anche oltre la mezzanotte', () => {
    expect(arrival('08:30', 5400)).toEqual({ time: '10:00', days: 0 });
    expect(arrival('23:30', 3600)).toEqual({ time: '00:30', days: 1 });
    expect(arrival('00:00', 2 * 86400)).toEqual({ time: '00:00', days: 2 });
    expect(arrival('', 60)).toBeNull();
    expect(arrival('25:00', 60)).toBeNull();
  });
});

describe('tappe', () => {
  it('fa la media come distanza totale su tempo totale', () => {
    const t = trip([
      { distance: 100_000, speed: toMs(100, 'kmh'), stop: 900 },
      { distance: 100_000, speed: toMs(50, 'kmh'), stop: 0 },
    ])!;
    expect(t.moving).toBeCloseTo(3 * 3600, 6);
    expect(t.total).toBeCloseTo(3.25 * 3600, 6);
    expect(fromMs(t.movingAverage, 'kmh')).toBeCloseTo(200 / 3, 9);
    expect(fromMs(t.overallAverage, 'kmh')).toBeCloseTo(200 / 3.25, 9);
  });
  it('senza tappe non dà risultato', () => {
    expect(trip([])).toBeNull();
  });
});
