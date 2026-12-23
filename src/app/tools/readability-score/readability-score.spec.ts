// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  analyze, countLetters, countSyllables, durationSeconds, fleschBand, fleschKincaidRaw, fleschRaw, formatClock, frequentWords, gulpeaseBand,
  gulpeaseRaw, parseIntIn, splitSentences, tokenize, type AnalyzeOptions,
} from './readability-score';

const OPT_IT: AnalyzeOptions = { lang: 'it', longAt: 25, ignoreCommon: true };
const OPT_EN: AnalyzeOptions = { lang: 'en', longAt: 25, ignoreCommon: true };

describe('formule', () => {
  it('Gulpease: 89 + (300·frasi − 10·lettere) / parole', () => {
    expect(gulpeaseRaw(500, 100, 5)).toBe(54);
    expect(gulpeaseRaw(21, 5, 1)).toBe(107);
    expect(gulpeaseRaw(51, 3, 1)).toBe(19);
  });
  it('Flesch Reading Ease e Flesch-Kincaid grade (100 parole, 5 frasi, 130 sillabe)', () => {
    expect(fleschRaw(100, 5, 130)).toBeCloseTo(76.555, 6);
    expect(fleschKincaidRaw(100, 5, 130)).toBeCloseTo(7.55, 6);
  });
  it('fasce di Gulpease: 80, 60, 40 come soglie per elementare, media, superiore', () => {
    expect(gulpeaseBand(80)).toEqual({ level: 'easy', elementary: true, middle: true, high: true });
    expect(gulpeaseBand(79.9)).toEqual({ level: 'medium', elementary: false, middle: true, high: true });
    expect(gulpeaseBand(60)).toMatchObject({ level: 'medium' });
    expect(gulpeaseBand(59)).toEqual({ level: 'hard', elementary: false, middle: false, high: true });
    expect(gulpeaseBand(39)).toEqual({ level: 'veryHard', elementary: false, middle: false, high: false });
  });
  it('fasce di Flesch', () => {
    expect(fleschBand(95)).toBe('veryEasy');
    expect(fleschBand(90)).toBe('veryEasy');
    expect(fleschBand(75)).toBe('fairlyEasy');
    expect(fleschBand(65)).toBe('standard');
    expect(fleschBand(55)).toBe('fairlyDifficult');
    expect(fleschBand(40)).toBe('difficult');
    expect(fleschBand(-5)).toBe('veryDifficult');
  });
});

describe('parole, lettere e frasi', () => {
  it('parole con apostrofo e trattino interni restano intere', () => {
    expect(tokenize("L'amico well-known, 3.5 kg!")).toEqual(["L'amico", 'well-known', '3.5', 'kg']);
    expect(tokenize('1.000,50 euro, 2. Poi 3.')).toEqual(['1.000,50', 'euro', '2', 'Poi', '3']);
  });
  it('lettere: solo lettere e cifre', () => {
    expect(countLetters('Il gatto dorme.')).toBe(12);
    expect(countLetters("l'è 12")).toBe(4);
  });
  it('frasi: . ! ? … e a capo, non i decimali', () => {
    expect(splitSentences('Ciao! Come stai? Bene.').map((s) => s.words)).toEqual([1, 2, 1]);
    expect(splitSentences('Costa 3.5 euro. Ok').length).toBe(2);
    expect(splitSentences('Titolo\n\nUn testo... poi altro').map((s) => s.text)).toEqual(['Titolo', 'Un testo...', 'poi altro']);
    expect(splitSentences('Disse: «Vado.» Poi uscì.').length).toBe(2);
  });
  it('testo senza parole', () => {
    expect(splitSentences('... !!! \n  ')).toEqual([]);
    expect(analyze('   ... ', OPT_IT)).toBeNull();
    expect(analyze('', OPT_EN)).toBeNull();
  });
});

describe('sillabe (euristica)', () => {
  it('italiano', () => {
    const cases: [string, number][] = [
      ['casa', 2], ['gatto', 2], ['scuola', 2], ['paese', 3], ['quando', 2], ['città', 2], ['Italia', 3], ['gioia', 2], ['a', 1], ['il', 1],
      ['costituzionalmente', 7],
    ];
    for (const [w, n] of cases) expect(countSyllables(w, 'it'), w).toBe(n);
  });
  it('inglese', () => {
    const cases: [string, number][] = [
      ['the', 1], ['cat', 1], ['table', 2], ['make', 1], ['jumped', 1], ['wanted', 2], ['beautiful', 3], ['syllable', 3], ['boxes', 2], ['reading', 2],
      ['Hello', 2], ['readability', 5],
    ];
    for (const [w, n] of cases) expect(countSyllables(w, 'en'), w).toBe(n);
  });
  it('parole composte si sommano, i numeri valgono 0', () => {
    expect(countSyllables("l'amico", 'it')).toBe(1 + 3);
    expect(countSyllables('well-known', 'en')).toBe(2);
    expect(countSyllables('2026', 'en')).toBe(0);
  });
});

describe('analyze', () => {
  it('Gulpease su un testo noto (calcolato a mano)', () => {
    const a = analyze('Esperienziale interdisciplinarietà costituzionalmente.', OPT_IT)!;
    expect([a.letters, a.words, a.sentences]).toEqual([51, 3, 1]);
    expect(a.gulpease).toBe(19);
  });
  it('Gulpease è limitato a 0-100', () => {
    expect(analyze('Il gatto dorme sul divano.', OPT_IT)!.gulpease).toBe(100);
    expect(analyze('Anticostituzionalissimamente interdisciplinarietà incomprensibilmente.', OPT_IT)!.gulpease).toBe(0);
  });
  it('Flesch su «The cat sat on the mat.»', () => {
    const a = analyze('The cat sat on the mat.', OPT_EN)!;
    expect([a.words, a.sentences, a.syllables]).toEqual([6, 1, 6]);
    expect(a.flesch).toBeCloseTo(116.145, 6);
    expect(a.fleschKincaid).toBeCloseTo(-1.45, 6);
  });
  it('medie e conteggi', () => {
    const a = analyze('Il cane dorme. Il gatto corre nel giardino grande.', OPT_IT)!;
    expect(a.sentences).toBe(2);
    expect(a.words).toBe(9);
    expect(a.wordsPerSentence).toBe(4.5);
    expect(a.lettersPerWord).toBeCloseTo(a.letters / 9, 10);
  });
  it('frasi lunghe oltre la soglia, dalla più lunga', () => {
    const long = Array(12).fill('parola').join(' ') + '.';
    const longer = Array(20).fill('parola').join(' ') + '.';
    const a = analyze(`Breve. ${long} ${longer}`, { ...OPT_EN, longAt: 10 })!;
    expect(a.longCount).toBe(2);
    expect(a.longSentences.map((s) => s.words)).toEqual([20, 12]);
    expect(analyze(`Breve. ${long}`, { ...OPT_EN, longAt: 12 })!.longCount).toBe(0);
  });
  it('testo molto lungo: tagliato al limite senza errori', () => {
    const a = analyze('parola '.repeat(60_000), OPT_IT)!;
    expect(a.words).toBeLessThanOrEqual(28_572);
    expect(Number.isFinite(a.gulpease)).toBe(true);
  });
});

describe('parole frequenti', () => {
  const toks = tokenize("Il gatto e il cane. Il gatto dorme, il cane corre; l'amico del gatto.");
  it('ignora le parole comuni e divide le elisioni', () => {
    expect(frequentWords(toks, 'it', true, 3)).toEqual([
      { word: 'gatto', count: 3 }, { word: 'cane', count: 2 }, { word: 'amico', count: 1 },
    ]);
  });
  it('senza il filtro compaiono anche le parole comuni', () => {
    expect(frequentWords(toks, 'it', false, 1)).toEqual([{ word: 'gatto', count: 3 }]);
    expect(frequentWords(tokenize('the the the cat'), 'en', false, 1)[0].word).toBe('the');
    expect(frequentWords(tokenize('the the the cat'), 'en', true, 5)).toEqual([{ word: 'cat', count: 1 }]);
  });
  it('niente numeri né parole di due lettere', () => {
    expect(frequentWords(tokenize('12 12 ok ok casa'), 'it', true)).toEqual([{ word: 'casa', count: 1 }]);
  });
});

describe('casi limite di testo e fasce', () => {
  it('virgolette singole tipografiche dopo il punto chiudono la frase', () => {
    expect(splitSentences('He said ‘go.’ Then left.').map((s) => s.words)).toEqual([3, 2]);
  });
  it('accenti scomposti (NFD) contano come quelli composti', () => {
    const testo = 'La sàgoma è però lì.';
    expect(analyze(testo.normalize('NFD'), OPT_IT)).toEqual(analyze(testo, OPT_IT));
  });
  it('le forme elise non finiscono fra le parole frequenti', () => {
    expect(frequentWords(tokenize("dell'anno nell'anno all'alba"), 'it', true).map((w) => w.word)).toEqual(['anno', 'alba']);
  });
  it('in inglese le contrazioni non producono «don» o «isn»', () => {
    expect(frequentWords(tokenize("Don't stop, it isn’t Anna's cat. Anna agrees."), 'en', true).map((w) => w.word)).toEqual(['anna', 'agrees', 'cat', 'stop']);
  });
  it('la fascia concorda col numero mostrato (una cifra decimale)', () => {
    expect(gulpeaseBand(79.96)).toMatchObject({ level: 'easy', elementary: true });
    expect(fleschBand(89.97)).toBe('veryEasy');
  });
});

describe('tempi e campi', () => {
  it('tempo di lettura e parlato', () => {
    expect(durationSeconds(200, 200)).toBe(60);
    expect(durationSeconds(238, 238)).toBe(60);
    expect(durationSeconds(130, 130)).toBe(60);
    expect(durationSeconds(1000, 200)).toBe(300);
  });
  it('formato orologio', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(72)).toBe('1:12');
    expect(formatClock(3725)).toBe('1:02:05');
  });
  it('validazione degli interi', () => {
    expect(parseIntIn('200', { min: 50, max: 1000 })).toBe(200);
    expect(parseIntIn(' 50 ', { min: 50, max: 1000 })).toBe(50);
    for (const bad of ['', '49', '1001', '2.5', '-3', 'abc', '1e3']) expect(parseIntIn(bad, { min: 50, max: 1000 }), bad).toBeNull();
  });
});
