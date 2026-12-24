// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_CHUNK, clampWpm, delayFor, formatDuration, graphemes, nextSentence, pivotIndex, previousSentence, remainingMs, splitAtPivot,
  tokenize, type Timing,
} from './speed-reader';

const t: Timing = { wpm: 300, punctuation: true, longWords: false };

describe('speed-reader', () => {
  it('divide in parole e riconosce le pause', () => {
    const tk = tokenize('Ciao, mondo. «Va bene?» sì\n\nAltro');
    expect(tk.map((x) => x.text)).toEqual(['Ciao,', 'mondo.', '«Va', 'bene?»', 'sì', 'Altro']);
    expect(tk.map((x) => x.pause)).toEqual(['clause', 'sentence', 'none', 'sentence', 'paragraph', 'paragraph']);
    expect(tk.map((x) => x.start)).toEqual([true, false, true, false, true, true]);
  });

  it('gestisce testo vuoto e trattini isolati', () => {
    expect(tokenize('  \n\n ')).toEqual([]);
    const tk = tokenize('uno — due');
    expect(tk.map((x) => x.text)).toEqual(['uno', 'due']);
    expect(tk[0].pause).toBe('clause');
  });

  it('spezza le parole troppo lunghe senza perdere caratteri', () => {
    const word = 'precipitevolissimevolmente';
    const parts = tokenize(word).map((x) => x.text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => graphemes(p).length <= MAX_CHUNK)).toBe(true);
    expect(parts.join('').replace(/-/g, '')).toBe(word);
    expect(tokenize('socio-economico.').map((x) => [x.text, x.pause])).toEqual([['socio-', 'none'], ['economico.', 'paragraph']]);
    expect(tokenize('e-mail').map((x) => x.text)).toEqual(['e-mail']);
  });

  it('calcola il punto di fissazione ignorando la punteggiatura iniziale', () => {
    expect(pivotIndex('a')).toBe(0);
    expect(pivotIndex('casa')).toBe(1);
    expect(pivotIndex('lettura')).toBe(2);
    expect(pivotIndex('straordinario')).toBe(3);
    expect(pivotIndex('«casa»')).toBe(2);
    expect(pivotIndex('...')).toBe(1);
    expect(splitAtPivot('casa,')).toEqual(['c', 'a', 'sa,']);
    expect(splitAtPivot('e\u0300')).toEqual(['', 'e\u0300', '']);
  });

  it('calcola i tempi', () => {
    const [plain, comma, end] = tokenize('uno due, tre. quattro');
    expect(delayFor(plain, t)).toBe(200);
    expect(delayFor(comma, t)).toBe(300);
    expect(delayFor(end, t)).toBe(440);
    expect(delayFor(end, { ...t, punctuation: false })).toBe(200);
    const [long] = tokenize('biblioteca fine');
    expect(delayFor(long, { ...t, longWords: true })).toBe(260);
    expect(remainingMs(tokenize('a b c'), 1, { ...t, punctuation: false })).toBe(400);
  });

  it('limita le parole al minuto', () => {
    expect(clampWpm(10)).toBe(60);
    expect(clampWpm(5000)).toBe(1000);
    expect(clampWpm(NaN)).toBe(250);
  });

  it('formatta le durate', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(61_200)).toBe('1:02');
    expect(formatDuration(3_600_000)).toBe('1:00:00');
  });

  it('salta tra le frasi', () => {
    const tk = tokenize('Uno due. Tre quattro. Cinque sei.');
    expect(nextSentence(tk, 0)).toBe(2);
    expect(nextSentence(tk, 4)).toBe(5);
    expect(previousSentence(tk, 3)).toBe(2);
    expect(previousSentence(tk, 2)).toBe(0);
    expect(previousSentence(tk, 0)).toBe(0);
    expect(nextSentence([], 0)).toBe(0);
  });
});
