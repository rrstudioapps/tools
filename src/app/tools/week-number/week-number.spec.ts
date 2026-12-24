// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  dayOfYear, daysInYear, isoLabel, isoWeek, julian, parseDate, toInputDate, usWeek, utc, weekRange, weeksInYear, yearWeeks,
} from './week-number';

const d = (s: string) => parseDate(s)!;

describe('parseDate', () => {
  it('accetta solo date esistenti', () => {
    expect(parseDate('2024-02-29')).toBe(utc(2024, 2, 29));
    for (const s of ['2026-02-29', '2026-13-01', '2026-00-10', '1582-12-31', '26-1-1', '', 'oggi']) expect(parseDate(s)).toBeNull();
    expect(toInputDate(utc(2026, 1, 5))).toBe('2026-01-05');
  });
});

describe('settimana ISO 8601', () => {
  it('esempi di riferimento a cavallo d\'anno', () => {
    const cases: [string, string][] = [
      ['1977-01-01', '1976-W53-6'], ['2005-01-01', '2004-W53-6'], ['2007-12-31', '2008-W01-1'], ['2008-12-28', '2008-W52-7'],
      ['2008-12-29', '2009-W01-1'], ['2009-12-31', '2009-W53-4'], ['2010-01-03', '2009-W53-7'], ['2010-01-04', '2010-W01-1'],
    ];
    for (const [date, label] of cases) expect(isoLabel(isoWeek(d(date)))).toBe(label);
  });
  it('anni di 53 settimane', () => {
    for (const y of [2004, 2009, 2015, 2020, 2026]) expect(weeksInYear(y, 'iso')).toBe(53);
    for (const y of [2021, 2024, 2025, 2027]) expect(weeksInYear(y, 'iso')).toBe(52);
  });
  it('date di una settimana', () => {
    const r = weekRange(2026, 1, 'iso')!;
    expect([toInputDate(r.start), toInputDate(r.end)]).toEqual(['2025-12-29', '2026-01-04']);
    expect(weekRange(2025, 53, 'iso')).toBeNull();
    expect(weekRange(2026, 0, 'iso')).toBeNull();
    expect(weekRange(1500, 1, 'iso')).toBeNull();
  });
});

describe('settimana USA', () => {
  it('la 1 contiene il 1° gennaio, domenica è il primo giorno', () => {
    expect(usWeek(d('2027-01-01'))).toEqual({ year: 2027, week: 1, day: 6 });
    expect(usWeek(d('2027-01-03'))).toEqual({ year: 2027, week: 2, day: 1 });
    expect(usWeek(d('2026-12-31'))).toEqual({ year: 2026, week: 53, day: 5 });
    // 2000: sabato 1° gennaio e anno bisestile, 54 settimane
    expect(weeksInYear(2000, 'us')).toBe(54);
  });
  it('prima e ultima settimana tagliate sull\'anno', () => {
    const first = weekRange(2027, 1, 'us')!;
    expect([toInputDate(first.start), toInputDate(first.end)]).toEqual(['2027-01-01', '2027-01-02']);
    const last = weekRange(2026, 53, 'us')!;
    expect([toInputDate(last.start), toInputDate(last.end)]).toEqual(['2026-12-27', '2026-12-31']);
  });
  it('ogni giorno sta nella settimana elencata', () => {
    for (const system of ['iso', 'us'] as const) {
      const of = system === 'iso' ? isoWeek : usWeek;
      for (const r of yearWeeks(2026, system)) {
        expect(of(r.start).week).toBe(r.week);
        expect(of(r.end).week).toBe(r.week);
      }
    }
    expect(yearWeeks(0, 'iso')).toEqual([]);
  });
});

describe('giorno dell\'anno e giuliano', () => {
  it('giorno e lunghezza dell\'anno', () => {
    expect(dayOfYear(d('2024-12-31'))).toBe(366);
    expect(dayOfYear(d('2026-03-01'))).toBe(60);
    expect(daysInYear(2100)).toBe(365);
    expect(daysInYear(2000)).toBe(366);
  });
  it('valori noti del giorno giuliano', () => {
    expect(julian(d('2000-01-01'))).toEqual({ jdn: 2451545, jd: 2451544.5, mjd: 51544, ordinal: '00001' });
    expect(julian(d('1970-01-01')).mjd).toBe(40587);
    expect(julian(d('2026-12-31')).ordinal).toBe('26365');
  });
});
