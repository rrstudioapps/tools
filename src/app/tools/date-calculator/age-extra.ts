// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Curiosità sulla data di nascita (segno zodiacale, anno cinese) e differenza di età tra due persone. */
import { type Ymd, compareDates, dateDifference } from './dates';

// ---- Segno zodiacale occidentale (zodiaco tropicale, date di passaggio medie) ----

export type ZodiacSign =
  | 'aries' | 'taurus' | 'gemini' | 'cancer' | 'leo' | 'virgo'
  | 'libra' | 'scorpio' | 'sagittarius' | 'capricorn' | 'aquarius' | 'pisces';
export const ZODIAC_SIGNS: readonly ZodiacSign[] = [
  'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces',
];

/** Primo giorno di ogni segno (mese, giorno), in ordine di calendario a partire dal 20 gennaio. */
const ZODIAC_STARTS: readonly (readonly [number, number, ZodiacSign])[] = [
  [1, 20, 'aquarius'], [2, 19, 'pisces'], [3, 21, 'aries'], [4, 20, 'taurus'], [5, 21, 'gemini'], [6, 21, 'cancer'],
  [7, 23, 'leo'], [8, 23, 'virgo'], [9, 23, 'libra'], [10, 23, 'scorpio'], [11, 22, 'sagittarius'], [12, 22, 'capricorn'],
];

/** Segno zodiacale di una data (le date di passaggio cambiano di un giorno da un anno all'altro: sono medie). */
export function zodiacSign(m: number, d: number): ZodiacSign {
  let sign: ZodiacSign = 'capricorn'; // dal 1 al 19 gennaio
  for (const [sm, sd, s] of ZODIAC_STARTS) {
    if (m > sm || (m === sm && d >= sd)) sign = s;
  }
  return sign;
}

// ---- Anno cinese ----

export type ChineseAnimal =
  | 'rat' | 'ox' | 'tiger' | 'rabbit' | 'dragon' | 'snake' | 'horse' | 'goat' | 'monkey' | 'rooster' | 'dog' | 'pig';
export const CHINESE_ANIMALS: readonly ChineseAnimal[] = [
  'rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig',
];

/** Animale dell'anno solare indicato (1900, 1912, 2020 = topo). */
export function animalOfYear(y: number): ChineseAnimal {
  return CHINESE_ANIMALS[(((y - 4) % 12) + 12) % 12];
}

export interface ChineseYear {
  /** Un animale se la data è certa, due (anno precedente e anno solare) se cade nel periodo in cui il Capodanno cinese varia. */
  animals: ChineseAnimal[];
  uncertain: boolean;
}

/**
 * Animale dell'anno cinese. Il Capodanno cinese cade tra il 21 gennaio e il 20 febbraio e dipende dalla luna:
 * fino al 20 gennaio vale l'anno precedente, dopo il 20 febbraio quello solare; tra le due date non si può dire
 * senza la tabella dei Capodanni, e si restituiscono entrambi gli animali.
 */
export function chineseYear(birth: Ymd): ChineseYear {
  const { y, m, d } = birth;
  if (m === 1 && d <= 20) return { animals: [animalOfYear(y - 1)], uncertain: false };
  if ((m === 1 && d >= 21) || (m === 2 && d <= 20)) return { animals: [animalOfYear(y - 1), animalOfYear(y)], uncertain: true };
  return { animals: [animalOfYear(y)], uncertain: false };
}

// ---- Differenza tra due persone ----

export interface PersonGap {
  /** Chi è nato prima: 'a', 'b' o 'same' (stessa data). */
  older: 'a' | 'b' | 'same';
  years: number;
  months: number;
  days: number;
  totalDays: number;
}

/** Differenza di età tra due date di nascita (sempre positiva, con chi è più grande). */
export function personGap(a: Ymd, b: Ymd): PersonGap {
  const cmp = compareDates(a, b);
  const diff = dateDifference(a, b);
  return {
    older: cmp === 0 ? 'same' : cmp < 0 ? 'a' : 'b',
    years: diff.years,
    months: diff.months,
    days: diff.days,
    totalDays: diff.totalDays,
  };
}
