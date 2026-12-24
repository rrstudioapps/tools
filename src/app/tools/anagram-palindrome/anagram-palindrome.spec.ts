// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  ALPHABETS, compareAnagram, countLetters, isPalindrome, isWordPalindrome, isogramWords, missingLetters, repeatedLetters,
  shuffleLetters, units,
} from './anagram-palindrome';

const o = { ignoreAccents: true, digits: true };
const u = (s: string) => units(s, o);

describe('anagram-palindrome', () => {
  it('normalizza maiuscole, accenti e punteggiatura', () => {
    expect(u('È già, 2!')).toEqual(['e', 'g', 'i', 'a', '2']);
    expect(units('È2', { ignoreAccents: false, digits: false })).toEqual(['è']);
    // la forma scomposta e quella composta coincidono
    expect(units('e\u0300', { ignoreAccents: false, digits: true })).toEqual(['è']);
    // il dakuten giapponese non è un accento da togliere
    expect(u('が')).toEqual(['が']);
    expect(u(' ,.! ')).toEqual([]);
  });

  it('riconosce gli anagrammi', () => {
    const r = compareAnagram(u('Attore'), u('Teatro'));
    expect(r).toEqual({ anagram: true, identical: false, onlyA: [], onlyB: [] });
    expect(compareAnagram(u('Dormitory'), u('Dirty room')).anagram).toBe(true);
  });

  it('elenca le lettere in più, comprese le ripetizioni', () => {
    const r = compareAnagram(u('casa'), u('cassa'));
    expect(r.anagram).toBe(false);
    expect(r.onlyA).toEqual([]);
    expect(r.onlyB).toEqual([{ letter: 's', count: 1 }]);
  });

  it('distingue testi identici e testi vuoti', () => {
    expect(compareAnagram(u('Roma!'), u('roma')).identical).toBe(true);
    expect(compareAnagram([], []).anagram).toBe(false);
  });

  it('riconosce i palindromi', () => {
    expect(isPalindrome(u('I topi non avevano nipoti'))).toBe(true);
    expect(isPalindrome(u('A man, a plan, a canal: Panama'))).toBe(true);
    expect(isPalindrome(u('casa'))).toBe(false);
    expect(isPalindrome(u('a'))).toBe(true);
    expect(isPalindrome([])).toBe(false);
  });

  it('riconosce i palindromi di parole', () => {
    expect(isWordPalindrome('Fall leaves after leaves fall.', o)).toBe(true);
    expect(isWordPalindrome('uno due tre', o)).toBe(false);
    expect(isWordPalindrome('solo', o)).toBe(false);
  });

  it('trova le lettere mancanti per un pangramma', () => {
    expect(missingLetters('The quick brown fox jumps over the lazy dog', ALPHABETS.en)).toEqual([]);
    expect(missingLetters('Quel vituperabile xenofobo zelante assaggia il whisky ed esclama: alleluja!', ALPHABETS.it)).toEqual([]);
    expect(missingLetters('abc', 'abcd')).toEqual(['d']);
    expect(ALPHABETS.it).toHaveLength(21);
    expect(ALPHABETS.en).toHaveLength(26);
  });

  it('conta le lettere e trova quelle ripetute', () => {
    expect(countLetters(u('banana'))).toEqual([{ letter: 'a', count: 3 }, { letter: 'n', count: 2 }, { letter: 'b', count: 1 }]);
    expect(repeatedLetters(u('background'))).toEqual([]);
    expect(repeatedLetters(u('casa'))).toEqual([{ letter: 'a', count: 2 }]);
  });

  it('elenca le parole isogramma, le più lunghe prima e senza doppioni', () => {
    expect(isogramWords('Il nome Mario, mario e Bologna: fiume', o)).toEqual(['mario', 'fiume', 'nome']);
  });

  it('mescola in modo ripetibile lasciando spazi e punteggiatura', () => {
    const text = 'Ciao, mondo bello!';
    const a = shuffleLetters(text, '42', 'words');
    expect(shuffleLetters(text, '42', 'words')).toBe(a);
    expect(a).toMatch(/^\p{L}{4}, \p{L}{5} \p{L}{5}!$/u);
    a.split(' ').forEach((w, i) => expect([...u(w)].sort()).toEqual([...u(text.split(' ')[i])].sort()));
    const all = shuffleLetters(text, '42', 'all');
    expect(all).toMatch(/^\p{L}{4}, \p{L}{5} \p{L}{5}!$/u);
    expect([...u(all)].sort()).toEqual([...u(text)].sort());
  });

  it('semi diversi danno risultati diversi', () => {
    const text = 'abcdefghijklmnop';
    expect(shuffleLetters(text, 'uno', 'all')).not.toBe(shuffleLetters(text, 'due', 'all'));
  });
});
