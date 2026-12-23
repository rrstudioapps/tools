// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { animalOfYear, chineseYear, personGap, zodiacSign } from './age-extra';

const ymd = (y: number, m: number, d: number) => ({ y, m, d });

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
