// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ageReport, animalOfYear, chineseYear, personGap, zodiacSign } from './age-calculator';

const ymd = (y: number, m: number, d: number) => ({ y, m, d });

describe('ageReport', () => {
  it('età in anni, mesi e giorni con giorni totali e settimane', () => {
    const r = ageReport(ymd(1990, 5, 15), ymd(2026, 12, 7));
    expect(r).toMatchObject({ years: 36, months: 6, days: 22 });
    expect(r?.totalMonths).toBe(36 * 12 + 6);
    expect(r?.weeks).toBe(Math.floor(r!.totalDays / 7));
    expect(r!.weeks * 7 + r!.weekDays).toBe(r!.totalDays);
    expect(r?.nextBirthday).toEqual(ymd(2027, 5, 15));
    expect(r?.turning).toBe(37);
  });
  it('giorno della settimana di nascita', () => {
    expect(ageReport(ymd(2000, 1, 1), ymd(2000, 1, 2))?.birthWeekday).toBe(6); // sabato
  });
  it('nato il 29 febbraio: anno non bisestile compie il 28', () => {
    const r = ageReport(ymd(2000, 2, 29), ymd(2026, 12, 7));
    expect(r?.nextBirthday).toEqual(ymd(2027, 2, 28));
    expect(r?.years).toBe(26);
    const onDay = ageReport(ymd(2000, 2, 29), ymd(2027, 2, 28));
    expect(onDay).toMatchObject({ years: 27, isBirthdayToday: true, daysToBirthday: 0 });
  });
  it('nato il 29 febbraio: negli anni bisestili il compleanno è il 29', () => {
    const r = ageReport(ymd(2000, 2, 29), ymd(2027, 3, 1));
    expect(r?.nextBirthday).toEqual(ymd(2028, 2, 29));
    expect(r?.turning).toBe(28);
  });
  it('fine mese: nato il 31 gennaio, riferimento 28 febbraio', () => {
    const r = ageReport(ymd(2001, 1, 31), ymd(2001, 2, 28));
    expect(r).toMatchObject({ years: 0, months: 1, days: 0, totalDays: 28 });
  });
  it('stesso giorno: età zero, compleanno oggi', () => {
    const r = ageReport(ymd(2026, 5, 5), ymd(2026, 5, 5));
    expect(r).toMatchObject({ years: 0, months: 0, days: 0, totalDays: 0, isBirthdayToday: true });
  });
  it('nascita nel futuro rispetto al riferimento: null', () => {
    expect(ageReport(ymd(2030, 1, 1), ymd(2026, 12, 7))).toBeNull();
  });
  it('compleanno il giorno dopo il riferimento', () => {
    expect(ageReport(ymd(1980, 12, 8), ymd(2026, 12, 7))?.daysToBirthday).toBe(1);
  });
});

describe('segno zodiacale', () => {
  it('date di passaggio', () => {
    expect(zodiacSign(1, 19)).toBe('capricorn');
    expect(zodiacSign(1, 20)).toBe('aquarius');
    expect(zodiacSign(3, 20)).toBe('pisces');
    expect(zodiacSign(3, 21)).toBe('aries');
    expect(zodiacSign(12, 21)).toBe('sagittarius');
    expect(zodiacSign(12, 22)).toBe('capricorn');
    expect(zodiacSign(12, 31)).toBe('capricorn');
    expect(zodiacSign(1, 1)).toBe('capricorn');
    expect(zodiacSign(2, 29)).toBe('pisces');
  });
});

describe('anno cinese', () => {
  it('animale dell\'anno solare', () => {
    expect(animalOfYear(2020)).toBe('rat');
    expect(animalOfYear(1900)).toBe('rat');
    expect(animalOfYear(2024)).toBe('dragon');
    expect(animalOfYear(1)).toBe('rooster');
  });
  it('prima del 21 gennaio vale l\'anno precedente', () => {
    expect(chineseYear(ymd(2000, 1, 10))).toEqual({ animals: ['rabbit'], uncertain: false });
  });
  it('tra il 21 gennaio e il 20 febbraio è incerto', () => {
    expect(chineseYear(ymd(2000, 2, 5))).toEqual({ animals: ['rabbit', 'dragon'], uncertain: true });
    expect(chineseYear(ymd(2000, 1, 21)).uncertain).toBe(true);
    expect(chineseYear(ymd(2000, 2, 20)).uncertain).toBe(true);
  });
  it('dopo il 20 febbraio vale l\'anno solare', () => {
    expect(chineseYear(ymd(2000, 2, 21))).toEqual({ animals: ['dragon'], uncertain: false });
    expect(chineseYear(ymd(1990, 12, 31)).animals).toEqual(['horse']);
  });
});

describe('differenza tra due persone', () => {
  it('chi è più grande e di quanto', () => {
    const g = personGap(ymd(1990, 3, 10), ymd(1993, 5, 12));
    expect(g).toMatchObject({ older: 'a', years: 3, months: 2, days: 2 });
    expect(g.totalDays).toBeGreaterThan(1000);
  });
  it('ordine invertito: stessa differenza, l\'altro è più grande', () => {
    const g = personGap(ymd(1993, 5, 12), ymd(1990, 3, 10));
    expect(g).toMatchObject({ older: 'b', years: 3, months: 2, days: 2 });
  });
  it('stessa data', () => {
    expect(personGap(ymd(2000, 1, 1), ymd(2000, 1, 1))).toMatchObject({ older: 'same', totalDays: 0 });
  });
});
