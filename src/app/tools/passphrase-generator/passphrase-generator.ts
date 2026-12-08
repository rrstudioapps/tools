// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { WORDS_EN } from './wordlist-en';
import { WORDS_IT } from './wordlist-it';

/**
 * Passphrase in stile diceware: parole scelte a caso (e indipendenti) da una lista di 1024, cioè 10 bit per parola.
 * La sorgente è `crypto.getRandomValues` e ogni indice si ottiene per scarto (rejection sampling), senza la
 * distorsione del `% n`. Nei test la sorgente si sostituisce.
 */

export type U32 = () => number;
export const cryptoU32: U32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

export type Lang = 'it' | 'en';
export const LANGS: readonly Lang[] = ['it', 'en'];
export const WORDLISTS: Record<Lang, readonly string[]> = { it: WORDS_IT, en: WORDS_EN };

export const MIN_WORDS = 3;
export const MAX_WORDS = 12;
export const MAX_COUNT = 20;
export const MAX_SEPARATOR = 5;
/** Simboli che la passphrase può avere in coda (8 → 3 bit). */
export const SYMBOLS = '!@#$%&*?';
/** Tentativi al secondo ipotizzati per l'attaccante: un PC con GPU e un grande cluster. */
export const RATES: readonly number[] = [1e10, 1e12];

export interface Options {
  words: number;
  separator: string;
  capitalize: boolean;
  /** Una cifra 0-9 in coda. */
  number: boolean;
  /** Un simbolo di `SYMBOLS` in coda (dopo l'eventuale cifra). */
  symbol: boolean;
  lang: Lang;
}

export const DEFAULTS: Options = { words: 5, separator: '-', capitalize: false, number: false, symbol: false, lang: 'it' };

/** Intero uniforme in [0, range) con range ≤ 2^32, per scarto. */
export function below(range: number, u32: U32 = cryptoU32): number {
  if (range <= 1) return 0;
  const TWO32 = 2 ** 32;
  const limit = TWO32 - (TWO32 % range);
  for (;;) {
    const x = u32();
    if (x < limit) return x % range;
  }
}

/** Valida le opzioni; l'errore è una chiave del dizionario (`pph.err.<errore>`). */
export function validate(o: Options): string | null {
  if (!Number.isInteger(o.words) || o.words < MIN_WORDS || o.words > MAX_WORDS) return 'words';
  if (Array.from(o.separator).length > MAX_SEPARATOR || /[\p{Cc}]/u.test(o.separator)) return 'separator';
  return null;
}

export function validateCount(count: number): string | null {
  return Number.isInteger(count) && count >= 1 && count <= MAX_COUNT ? null : 'count';
}

const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);

export function generatePassphrase(o: Options, u32: U32 = cryptoU32): string {
  const list = WORDLISTS[o.lang];
  const picked: string[] = [];
  for (let i = 0; i < o.words; i++) {
    const w = list[below(list.length, u32)];
    picked.push(o.capitalize ? cap(w) : w);
  }
  let out = picked.join(o.separator);
  if (o.number) out += String(below(10, u32));
  if (o.symbol) out += SYMBOLS[below(SYMBOLS.length, u32)];
  return out;
}

export function generateMany(o: Options, count: number, u32: U32 = cryptoU32): string[] {
  return Array.from({ length: count }, () => generatePassphrase(o, u32));
}

/**
 * Entropia esatta in bit: parole × log2(dimensione della lista) + log2(10) per la cifra + log2(8) per il simbolo.
 * Maiuscola e separatore sono scelte fisse (note a chi attacca), quindi non aggiungono nulla.
 */
export function entropyBits(o: Options): number {
  const size = WORDLISTS[o.lang].length;
  return o.words * Math.log2(size) + (o.number ? Math.log2(10) : 0) + (o.symbol ? Math.log2(SYMBOLS.length) : 0);
}

export type TimeUnit = 'instant' | 'seconds' | 'minutes' | 'hours' | 'days' | 'years';
export interface Duration {
  unit: TimeUnit;
  value: number;
}

const UNIT_SECONDS: [Exclude<TimeUnit, 'instant'>, number][] = [
  ['years', 365.25 * 86400],
  ['days', 86400],
  ['hours', 3600],
  ['minutes', 60],
  ['seconds', 1],
];

/**
 * Tempo medio per trovare la frase provandole tutte: metà dei 2^bits casi a `rate` tentativi al secondo.
 * Si calcola con i logaritmi per non uscire dai limiti dei numeri.
 */
export function crackTime(bits: number, rate: number): Duration {
  const seconds = Math.pow(2, bits - 1) / rate;
  if (seconds < 1) return { unit: 'instant', value: seconds };
  for (const [unit, size] of UNIT_SECONDS) if (seconds >= size) return { unit, value: seconds / size };
  return { unit: 'seconds', value: seconds };
}

/** Numero leggibile: fino a 1000 una cifra decimale, oltre in notazione 3,2×10^12 (con il punto; la pagina lo adatta alla lingua). */
export function formatNumber(x: number): string {
  if (!Number.isFinite(x)) return '∞';
  if (x < 1000) return String(Math.round(x * 10) / 10);
  const [m, e] = x.toExponential(1).split('e');
  return `${m.replace(/\.0$/, '')}×10^${Number(e)}`;
}
