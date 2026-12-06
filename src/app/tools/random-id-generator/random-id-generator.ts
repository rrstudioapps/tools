// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * ID casuali in stile nanoid: alfabeto e lunghezza a scelta. La sorgente è `crypto.getRandomValues` e ogni simbolo si
 * ottiene per scarto (rejection sampling), quindi non c'è la distorsione del `% n`. Nei test la sorgente si sostituisce.
 */

/** Sorgente di interi a 32 bit non negativi. */
export type U32 = () => number;

export const cryptoU32: U32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

export const MIN_LENGTH = 1;
export const MAX_LENGTH = 256;
export const MAX_COUNT = 1000;
export const MIN_ALPHABET = 2;
export const MAX_ALPHABET = 256;
/** Massimo numero di ID per la stima di collisione (oltre non ha senso pratico). */
export const MAX_POPULATION = 1e18;

export type PresetKey = 'urlsafe' | 'numbers' | 'hex' | 'alnum' | 'unambiguous' | 'base58' | 'custom';

export const PRESET_ALPHABETS: Record<Exclude<PresetKey, 'custom'>, string> = {
  urlsafe: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-',
  numbers: '0123456789',
  hex: '0123456789abcdef',
  alnum: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  // senza 0 O 1 l I
  unambiguous: '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
  base58: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
};

export const PRESET_KEYS: readonly PresetKey[] = ['urlsafe', 'numbers', 'hex', 'alnum', 'unambiguous', 'base58', 'custom'];

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Alfabeto come elenco di simboli (uno per carattere Unicode): i doppioni vengono tolti, gli spazi e i caratteri di
 * controllo sono rifiutati perché renderebbero l'ID ambiguo da copiare.
 */
export function parseAlphabet(text: string): Result<{ symbols: string[]; duplicates: number }> {
  const all = Array.from(text);
  if (all.some((c) => /[\s\p{Cc}]/u.test(c))) return { ok: false, error: 'space' };
  const symbols = [...new Set(all)];
  if (symbols.length < MIN_ALPHABET) return { ok: false, error: 'small' };
  if (symbols.length > MAX_ALPHABET) return { ok: false, error: 'big' };
  return { ok: true, value: { symbols, duplicates: all.length - symbols.length } };
}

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

/** Un ID della lunghezza chiesta (in simboli) con l'alfabeto dato. */
export function generateId(symbols: readonly string[], length: number, u32: U32 = cryptoU32): string {
  let id = '';
  for (let i = 0; i < length; i++) id += symbols[below(symbols.length, u32)];
  return id;
}

export function generateIds(symbols: readonly string[], length: number, count: number, u32: U32 = cryptoU32): string[] {
  return Array.from({ length: count }, () => generateId(symbols, length, u32));
}

/** Bit di entropia di un ID: lunghezza × log2(dimensione dell'alfabeto). */
export function entropyBits(alphabetSize: number, length: number): number {
  return length * Math.log2(alphabetSize);
}

/**
 * Probabilità che almeno due su `n` ID siano uguali (paradosso del compleanno): 1 − e^(−n(n−1)/2N), con N = size^length.
 * Si calcola con i logaritmi (N può superare i limiti dei numeri) e `expm1` per non perdere precisione sui valori minuscoli.
 */
export function collisionProbability(alphabetSize: number, length: number, n: number): number {
  if (n < 2) return 0;
  const logPairs = Math.log(n) + Math.log(n - 1) - Math.LN2;
  const x = Math.exp(logPairs - length * Math.log(alphabetSize));
  return -Math.expm1(-x);
}

/** Quanti ID servono per arrivare alla probabilità `p` (0-1, escluso 1): circa √(2N·ln(1/(1−p))). */
export function idsForProbability(alphabetSize: number, length: number, p: number): number {
  const logN = length * Math.log(alphabetSize);
  return Math.exp((logN + Math.log(-2 * Math.log1p(-p))) / 2);
}

/** Notazione scientifica leggibile: 3,2×10^12 (con il punto; la pagina lo adatta alla lingua). */
export function formatSci(x: number): string {
  if (!Number.isFinite(x)) return '∞';
  if (x < 1000) return String(Math.round(x * 100) / 100);
  const [m, e] = x.toExponential(1).split('e');
  return `${m.replace(/\.0$/, '')}×10^${Number(e)}`;
}

/** Intero positivo da testo (ammette separatori delle migliaia); NaN se non valido. */
export function parseIntStrict(text: string): number {
  const t = text.trim().replace(/[.,'\s]/g, '');
  return /^\d{1,19}$/.test(t) ? Number(t) : NaN;
}

/** Valida i numeri inseriti; ogni errore è una chiave del dizionario (`rid.err.<errore>`). */
export function validateSizes(s: { length: number; count: number; population: number }): string | null {
  if (!Number.isInteger(s.length) || s.length < MIN_LENGTH || s.length > MAX_LENGTH) return 'length';
  if (!Number.isInteger(s.count) || s.count < 1 || s.count > MAX_COUNT) return 'count';
  if (!Number.isFinite(s.population) || s.population < 1 || s.population > MAX_POPULATION) return 'population';
  return null;
}
