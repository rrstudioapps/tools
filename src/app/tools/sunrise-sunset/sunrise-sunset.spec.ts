// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isValidZone } from '../timezone-converter/timezones';
import { CITIES } from './sunrise-sunset.cities';
import { daysInMonth, formatClock, formatDate, formatDuration, parseDate, solarPosition, sunDay, sunMonth, toCsv, type YMD } from './sunrise-sunset';

const minutesOf = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
/** Differenza di al massimo 2 minuti fra l'istante calcolato e l'ora pubblicata. */
function near(ms: number | null, zone: string, date: YMD, expected: string): void {
  expect(Math.abs(minutesOf(formatClock(ms, zone, date)) - minutesOf(expected))).toBeLessThanOrEqual(2);
}

describe('sunrise-sunset', () => {
  // valori dello U.S. Naval Observatory (aa.usno.navy.mil/api/rstt/oneday)
  const vectors = [
    { name: 'Roma, solstizio d’estate', date: { y: 2026, m: 6, d: 21 }, lat: 41.9, lon: 12.5, zone: 'Europe/Rome', dawn: '05:00', rise: '05:35', noon: '13:12', set: '20:49', dusk: '21:23' },
    { name: 'Londra, solstizio d’inverno', date: { y: 2026, m: 12, d: 21 }, lat: 51.5, lon: -0.13, zone: 'Europe/London', dawn: '07:23', rise: '08:04', noon: '11:59', set: '15:53', dusk: '16:34' },
    { name: 'Sydney, equinozio', date: { y: 2026, m: 3, d: 20 }, lat: -33.87, lon: 151.21, zone: 'Australia/Sydney', dawn: '06:33', rise: '06:58', noon: '13:03', set: '19:07', dusk: '19:32' },
  ];
  for (const v of vectors) {
    it(v.name, () => {
      const r = sunDay(v.date, v.lat, v.lon, v.zone);
      near(r.events.civil.rise, v.zone, v.date, v.dawn);
      near(r.events.sun.rise, v.zone, v.date, v.rise);
      near(r.noon, v.zone, v.date, v.noon);
      near(r.events.sun.set, v.zone, v.date, v.set);
      near(r.events.civil.set, v.zone, v.date, v.dusk);
    });
  }

  it('declinazione ai solstizi ed equazione del tempo ai primi di novembre', () => {
    expect(solarPosition(Date.UTC(2026, 5, 21, 8)).declination).toBeCloseTo(23.44, 1);
    expect(solarPosition(Date.UTC(2026, 11, 21, 21)).declination).toBeCloseTo(-23.44, 1);
    expect(solarPosition(Date.UTC(2026, 10, 3, 12)).eqTime).toBeCloseTo(16.4, 0);
  });

  it('sole di mezzanotte e notte polare', () => {
    const summer = sunDay({ y: 2026, m: 6, d: 21 }, 78.22, 15.63, 'Arctic/Longyearbyen');
    expect(summer.events.sun).toEqual({ state: 'up', rise: null, set: null });
    expect(summer.dayMinutes).toBe(1440);
    const winter = sunDay({ y: 2026, m: 12, d: 21 }, 78.22, 15.63, 'Arctic/Longyearbyen');
    expect(winter.events.sun.state).toBe('down');
    expect(winter.events.civil.state).toBe('down');
    expect(winter.events.astronomical.state).toBe('normal');
    expect(winter.dayMinutes).toBe(0);
  });

  it('i poli non producono NaN', () => {
    for (const lat of [90, -90]) {
      const r = sunDay({ y: 2026, m: 3, d: 1 }, lat, 0, 'UTC');
      expect(Number.isFinite(r.dayMinutes)).toBe(true);
      expect(Number.isFinite(r.noon)).toBe(true);
    }
  });

  it('crepuscolo astronomico assente d’estate alle medie latitudini alte', () => {
    expect(sunDay({ y: 2026, m: 6, d: 21 }, 52.52, 13.4, 'Europe/Berlin').events.astronomical.state).toBe('up');
  });

  it('a est della linea del cambio di data il mezzogiorno resta nel giorno chiesto', () => {
    const date = { y: 2026, m: 3, d: 10 };
    // Apia (Samoa): longitudine ovest ma fuso +13
    const r = sunDay(date, -13.83, -171.76, 'Pacific/Apia');
    expect(formatClock(r.noon, 'Pacific/Apia', date)).toMatch(/^12:[34]\d$/);
  });

  it('segnala il giorno diverso quando il fuso non è quello del luogo', () => {
    const date = { y: 2026, m: 6, d: 21 };
    expect(formatClock(Date.UTC(2026, 5, 20, 20, 0), 'UTC', date)).toBe('20:00 (−1)');
    expect(formatClock(Date.UTC(2026, 5, 22, 1, 30), 'UTC', date)).toBe('01:30 (+1)');
    expect(formatClock(null, 'UTC', date)).toBe('—');
  });

  it('date: valide, inesistenti e fuori intervallo', () => {
    expect(parseDate('2028-02-29')).toEqual({ y: 2028, m: 2, d: 29 });
    expect(parseDate('2026-02-29')).toBeNull();
    expect(parseDate('1899-12-31')).toBeNull();
    expect(parseDate('2101-01-01')).toBeNull();
    expect(parseDate('ciao')).toBeNull();
    expect(formatDate({ y: 2026, m: 3, d: 5 })).toBe('2026-03-05');
    expect(daysInMonth(2026, 2)).toBe(28);
  });

  it('mese intero, durata e CSV', () => {
    const month = sunMonth(2026, 6, 41.9, 12.5, 'Europe/Rome');
    expect(month).toHaveLength(30);
    expect(month[20].dayMinutes).toBeCloseTo(15 * 60 + 14, -1);
    expect(formatDuration(914.4)).toBe('15 h 14 min');
    expect(formatDuration(59.6)).toBe('1 h 00 min');
    expect(toCsv([['a', 'b'], ['1', '2']], ';')).toBe('a;b\r\n1;2\r\n');
  });

  it('le città hanno id unici, coordinate plausibili e fusi validi', () => {
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(CITIES.length);
    for (const c of CITIES) {
      expect(Math.abs(c.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(c.lon)).toBeLessThanOrEqual(180);
      expect(isValidZone(c.zone)).toBe(true);
    }
  });
});
