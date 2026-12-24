// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Lunghezza massima di ogni testo analizzato. */
export const MAX_TEXT = 20_000;

export interface NormalizeOptions {
  /** Tratta «è» come «e» (solo lettere latine: in altre scritture i segni cambiano la lettera). */
  ignoreAccents: boolean;
  /** Conta anche le cifre, oltre alle lettere. */
  digits: boolean;
}

export type ShuffleMode = 'words' | 'all';

const UNIT_DIGITS = /[\p{L}\p{N}]\p{M}*/gu;
const UNIT_LETTERS = /\p{L}\p{M}*/gu;

const pattern = (digits: boolean): RegExp => (digits ? UNIT_DIGITS : UNIT_LETTERS);

function fold(text: string, ignoreAccents: boolean): string {
  const lower = text.toLowerCase();
  return ignoreAccents ? lower.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC') : lower.normalize('NFC');
}

/** Lettere (ed eventualmente cifre) del testo, in minuscolo; spazi e punteggiatura non contano. */
export function units(text: string, o: NormalizeOptions): string[] {
  return fold(text, o.ignoreAccents).match(pattern(o.digits)) ?? [];
}

export interface LetterCount {
  letter: string;
  count: number;
}

function tally(list: readonly string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const u of list) map.set(u, (map.get(u) ?? 0) + 1);
  return map;
}

/** Conteggio delle lettere: prima le più frequenti, a parità in ordine alfabetico. */
export function countLetters(list: readonly string[]): LetterCount[] {
  return [...tally(list)]
    .map(([letter, count]) => ({ letter, count }))
    .sort((a, b) => b.count - a.count || a.letter.localeCompare(b.letter));
}

export interface AnagramResult {
  anagram: boolean;
  /** Stesse lettere nello stesso ordine: non è un anagramma vero. */
  identical: boolean;
  /** Lettere che il primo testo ha in più. */
  onlyA: LetterCount[];
  /** Lettere che il secondo testo ha in più. */
  onlyB: LetterCount[];
}

export function compareAnagram(a: readonly string[], b: readonly string[]): AnagramResult {
  const diff = (x: readonly string[], y: readonly string[]): LetterCount[] => {
    const other = tally(y);
    return countLetters(x)
      .map((c) => ({ letter: c.letter, count: c.count - (other.get(c.letter) ?? 0) }))
      .filter((c) => c.count > 0);
  };
  const onlyA = diff(a, b);
  const onlyB = diff(b, a);
  const anagram = a.length > 0 && onlyA.length === 0 && onlyB.length === 0;
  return { anagram, identical: anagram && a.join('') === b.join(''), onlyA, onlyB };
}

const mirrored = (list: readonly string[]): boolean => list.every((u, i) => u === list[list.length - 1 - i]);

/** Palindromo lettera per lettera (anche una lettera sola lo è). */
export function isPalindrome(list: readonly string[]): boolean {
  return list.length > 0 && mirrored(list);
}

/** Palindromo di parole: l'ordine delle parole è lo stesso letto al contrario (almeno due parole). */
export function isWordPalindrome(text: string, o: NormalizeOptions): boolean {
  const words = text
    .split(/\s+/)
    .map((w) => units(w, o).join(''))
    .filter(Boolean);
  return words.length > 1 && mirrored(words);
}

export const ALPHABETS = { it: 'abcdefghilmnopqrstuvz', en: 'abcdefghijklmnopqrstuvwxyz' } as const;

/** Lettere dell'alfabeto che mancano nel testo (accenti sempre ignorati): vuoto = pangramma. */
export function missingLetters(text: string, alphabet: string): string[] {
  const present = new Set(units(text, { ignoreAccents: true, digits: false }));
  return [...alphabet].filter((c) => !present.has(c));
}

/** Lettere che compaiono più di una volta: vuoto (con almeno una lettera) = isogramma. */
export function repeatedLetters(list: readonly string[]): LetterCount[] {
  return countLetters(list).filter((c) => c.count > 1);
}

/** Le parole del testo senza lettere ripetute (almeno 3 lettere), le più lunghe prima, senza doppioni. */
export function isogramWords(text: string, o: NormalizeOptions, limit = 10): string[] {
  const found = new Map<string, number>();
  for (const word of text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
    const u = units(word, o);
    if (u.length >= 3 && new Set(u).size === u.length) found.set(word.toLowerCase(), u.length);
  }
  return [...found]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([w]) => w);
}

/** Generatore deterministico (mulberry32) con seme testuale (FNV-1a): stesso seme, stesso risultato. */
function seeded(seed: string): () => number {
  let a = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 0x01000193) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Mescola le lettere e le cifre lasciando al loro posto spazi e punteggiatura:
 * `words` scambia solo dentro ogni parola, `all` fra tutto il testo. Maiuscole e accenti viaggiano con la lettera.
 */
export function shuffleLetters(text: string, seed: string, mode: ShuffleMode): string {
  const rnd = seeded(seed);
  const shuffle = (part: string): string => {
    const found = part.match(UNIT_DIGITS) ?? [];
    for (let i = found.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [found[i], found[j]] = [found[j], found[i]];
    }
    let k = 0;
    return part.replace(UNIT_DIGITS, () => found[k++]);
  };
  const source = text.normalize('NFC');
  return mode === 'all' ? shuffle(source) : source.split(/(\s+)/).map(shuffle).join('');
}
