// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_EDIT, compare, cosine, damerau, editSimilarity, jaccard, jaro, jaroWinkler, levenshtein, ngrams, normalize, passages, words } from './text-similarity';

const opts = { ignoreCase: true, collapseSpaces: true, ignorePunct: false, ngram: 2, passage: 3 };

describe('distanze di modifica', () => {
  it('vettori noti di Levenshtein', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('flaw', 'lawn')).toBe(2);
    expect(levenshtein('Saturday', 'Sunday')).toBe(3);
    expect([levenshtein('', 'abc'), levenshtein('abc', ''), levenshtein('', '')]).toEqual([3, 3, 0]);
  });
  it('la trasposizione vale uno solo per Damerau (variante ristretta)', () => {
    expect([levenshtein('ab', 'ba'), damerau('ab', 'ba')]).toEqual([2, 1]);
    expect(damerau('CA', 'ABC')).toBe(3);
    expect(damerau('kitten', 'sitting')).toBe(3);
  });
  it('conta i caratteri fuori dal piano base una volta sola', () => {
    expect(levenshtein('a😀', 'a😁')).toBe(1);
    expect(editSimilarity(1, 'a😀', 'a😁')).toBe(0.5);
    expect(editSimilarity(0, '', '')).toBe(1);
  });
});

describe('Jaro e Jaro-Winkler', () => {
  it.each([
    ['MARTHA', 'MARHTA', 0.9444, 0.9611],
    ['DWAYNE', 'DUANE', 0.8222, 0.84],
    ['DIXON', 'DICKSONX', 0.7667, 0.8133],
  ])('%s / %s', (a, b, j, jw) => {
    expect(jaro(a, b)).toBeCloseTo(j, 4);
    expect(jaroWinkler(a, b)).toBeCloseTo(jw, 4);
  });
  it('casi limite', () => {
    expect([jaro('', ''), jaro('a', ''), jaro('abc', 'xyz'), jaro('a', 'a'), jaroWinkler('abc', 'abc')]).toEqual([1, 0, 0, 1, 1]);
  });
});

describe('insiemi e vettori', () => {
  it('Jaccard', () => {
    expect(jaccard(['a', 'b', 'c'], ['b', 'c', 'd'])).toBe(0.5);
    expect(jaccard(['a', 'a'], ['a'])).toBe(1);
    expect([jaccard([], []), jaccard(['a'], [])]).toEqual([1, 0]);
    // night / nacht: bigrammi comuni solo «ht», 1 su 7
    expect(jaccard(ngrams('night', 2), ngrams('nacht', 2))).toBeCloseTo(1 / 7, 10);
  });
  it('coseno', () => {
    expect(cosine(['a', 'b'], ['a', 'b'])).toBeCloseTo(1, 10);
    expect(cosine(['a', 'a', 'b'], ['a'])).toBeCloseTo(2 / Math.sqrt(5), 10);
    expect([cosine(['a'], ['b']), cosine([], []), cosine(['a'], [])]).toEqual([0, 1, 0]);
  });
  it('n-grammi e parole', () => {
    expect(ngrams('abc', 2)).toEqual(['ab', 'bc']);
    expect([ngrams('a', 3), ngrams('', 3)]).toEqual([['a'], []]);
    expect(words("L'acqua è PIÙ calda, 2 volte.", true).map((w) => w.value)).toEqual(["l'acqua", 'è', 'più', 'calda', '2', 'volte']);
  });
  it('normalizzazione', () => {
    expect(normalize('  Ciao,\r\n  Mondo! ', { ignoreCase: true, collapseSpaces: true, ignorePunct: true })).toBe('ciao mondo');
    expect(normalize('A  b', { ignoreCase: false, collapseSpaces: false, ignorePunct: false })).toBe('A  b');
    expect(normalize('e\u0301', opts)).toBe('\u00e9');
  });
});

describe('passaggi comuni', () => {
  it('evidenzia le sequenze presenti in entrambi senza perdere testo', () => {
    const a = 'Il gatto nero dorme sul divano.';
    const b = 'Ieri il gatto nero dorme in giardino.';
    const p = passages(a, b, 3, true);
    expect(p.a.filter((s) => s.shared).map((s) => s.text)).toEqual(['Il gatto nero dorme']);
    expect(p.b.filter((s) => s.shared).map((s) => s.text)).toEqual(['il gatto nero dorme']);
    expect(p.a.map((s) => s.text).join('')).toBe(a);
    expect(p.b.map((s) => s.text).join('')).toBe(b);
    expect(p.coverA).toBeCloseTo(4 / 6, 10);
    expect(p.coverB).toBeCloseTo(4 / 7, 10);
  });
  it('rispetta le maiuscole se richiesto e regge i testi vuoti', () => {
    expect(passages('Uno due', 'uno due', 2, false).coverA).toBe(0);
    expect(passages('', '', 3, true)).toEqual({ a: [], b: [], coverA: 0, coverB: 0 });
  });
});

describe('confronto', () => {
  it('testi uguali a meno di maiuscole e spazi', () => {
    const r = compare('Ciao  Mondo', 'ciao mondo ', opts);
    expect([r.identical, r.levenshtein?.distance, r.jaroWinkler, r.jaccardWords]).toEqual([true, 0, 1, 1]);
  });
  it('oltre il limite salta le misure per carattere', () => {
    const r = compare('a '.repeat(MAX_EDIT), 'a', opts);
    expect([r.levenshtein, r.damerau, r.jaroWinkler]).toEqual([null, null, null]);
    expect(r.jaccardWords).toBe(1);
  });
});
