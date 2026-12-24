// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  addMonths, dayPhase, deltaT, illumination, instantOf, isWaxing, localFields, monthCalendar, moonAge, moonPath,
  nextPhases, parseDate, phaseJde,
} from './moon-phase';

const MIN = 60_000;

describe('moon-phase', () => {
  it('Meeus es. 49.a: luna nuova del febbraio 1977', () => {
    expect(phaseJde(-283)).toBeCloseTo(2443192.65118, 4);
  });

  it('Meeus es. 49.b: primo ultimo quarto del 2044', () => {
    expect(phaseJde(544.75)).toBeCloseTo(2467636.49186, 4);
  });

  it('Meeus es. 48.a: frazione illuminata del 12 aprile 1992', () => {
    const ms = Date.UTC(1992, 3, 12) - deltaT(1992.28) * 1000;
    expect(illumination(ms)).toBeCloseTo(0.68, 2);
  });

  // istanti dello U.S. Naval Observatory (aa.usno.navy.mil/api/moon/phases)
  it('le dodici fasi dall’inizio del 2026 (entro 2 minuti)', () => {
    const usno: [string, number, number, number, number][] = [
      ['full', 1, 3, 10, 3], ['last', 1, 10, 15, 48], ['new', 1, 18, 19, 52], ['first', 1, 26, 4, 47],
      ['full', 2, 1, 22, 9], ['last', 2, 9, 12, 43], ['new', 2, 17, 12, 1], ['first', 2, 24, 12, 27],
      ['full', 3, 3, 11, 38], ['last', 3, 11, 9, 38], ['new', 3, 19, 1, 23], ['first', 3, 25, 19, 18],
    ];
    const got = nextPhases(Date.UTC(2026, 0, 1), usno.length);
    usno.forEach(([type, month, day, h, mi], i) => {
      expect(got[i].type).toBe(type);
      expect(Math.abs(got[i].ms - Date.UTC(2026, month - 1, day, h, mi))).toBeLessThan(2 * MIN);
    });
  });

  it('età: zero alla luna nuova, poco più di 14 giorni alla piena', () => {
    const newMoon = Date.UTC(2026, 0, 18, 19, 55);
    expect(moonAge(newMoon)).toBeLessThan(0.01);
    expect(moonAge(Date.UTC(2026, 1, 1, 22, 9))).toBeCloseTo(14.1, 1);
  });

  it('la fase principale vale solo nel suo giorno, nel fuso scelto', () => {
    // piena il 1° febbraio 2026 alle 22:09 UTC, cioè il giorno 2 a Tokyo
    expect(dayPhase({ y: 2026, m: 2, d: 1 }, 'UTC').name).toBe('full');
    expect(dayPhase({ y: 2026, m: 2, d: 1 }, 'Asia/Tokyo').name).toBe('waxingGibbous');
    expect(dayPhase({ y: 2026, m: 2, d: 2 }, 'Asia/Tokyo').name).toBe('full');
    expect(dayPhase({ y: 2026, m: 2, d: 3 }, 'UTC')).toEqual({ name: 'waningGibbous', event: null });
    expect(dayPhase({ y: 2026, m: 1, d: 20 }, 'UTC').name).toBe('waxingCrescent');
    expect(dayPhase({ y: 2026, m: 1, d: 13 }, 'UTC').name).toBe('waningCrescent');
  });

  it('calendario del mese: lunedì per primo e quattro fasi', () => {
    const weeks = monthCalendar(2026, 1, 'Europe/Rome');
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    // il 1° gennaio 2026 è giovedì
    expect(weeks[0].slice(0, 3)).toEqual([null, null, null]);
    const days = weeks.flat().filter((c) => c !== null);
    expect(days).toHaveLength(31);
    expect(days.filter((c) => c.event).map((c) => [c.date.d, c.name])).toEqual([[3, 'full'], [10, 'last'], [18, 'new'], [26, 'first']]);
  });

  it('date e ore non valide', () => {
    expect(parseDate('2026-02-30')).toBeNull();
    expect(parseDate('1800-01-01')).toBeNull();
    expect(instantOf('2026-01-01', '24:00', 'UTC')).toBeNull();
    expect(instantOf('', '10:00', 'UTC')).toBeNull();
    expect(instantOf('2026-01-01', '', 'UTC')).toBe(Date.UTC(2026, 0, 1, 12));
    expect(instantOf('2026-07-01', '12:00', 'Europe/Rome')).toBe(Date.UTC(2026, 6, 1, 10));
    expect(localFields(Date.UTC(2026, 6, 1, 10, 5), 'Europe/Rome')).toEqual({ date: '2026-07-01', time: '12:05' });
  });

  it('spostamento di mese con fine mese', () => {
    expect(addMonths({ y: 2026, m: 1, d: 31 }, 1)).toEqual({ y: 2026, m: 2, d: 28 });
    expect(addMonths({ y: 2026, m: 1, d: 15 }, -1)).toEqual({ y: 2025, m: 12, d: 15 });
  });

  it('disegno: lato illuminato e terminatore', () => {
    expect(moonPath(0.5, true)).toBe('M50 2A48 48 0 0 1 50 98A0 48 0 0 1 50 2Z');
    expect(moonPath(0.25, true)).toBe('M50 2A48 48 0 0 1 50 98A24 48 0 0 0 50 2Z');
    expect(moonPath(0.25, false)).toBe('M50 2A48 48 0 0 0 50 98A24 48 0 0 1 50 2Z');
    expect(moonPath(1.2, true)).toBe('M50 2A48 48 0 0 1 50 98A48 48 0 0 1 50 2Z');
    expect(isWaxing('first')).toBe(true);
    expect(isWaxing('waningCrescent')).toBe(false);
  });
});
