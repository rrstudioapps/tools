// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { analyze, segments, toCsv, type Options } from './word-frequency';

const base: Options = { size: 1, stop: 'none', exclude: '', caseSensitive: false, splitElisions: true, numbers: true, minLength: 1, show: 'all' };
const run = (text: string, o: Partial<Options> = {}) => analyze(text, { ...base, ...o });
const terms = (text: string, o: Partial<Options> = {}) => run(text, o).terms.map((t) => `${t.term}:${t.count}`);

describe('parole', () => {
  it('separa le elisioni italiane ma non le contrazioni inglesi', () => {
    expect(segments("L’acqua dell'altro, don't o'clock", base)).toEqual([["l'", 'acqua', "dell'", 'altro'], ["don't", "o'clock"]]);
    expect(segments("l'acqua", { ...base, splitElisions: false })).toEqual([["l'acqua"]]);
  });

  it('con le parole vuote escluse restano le parole piene', () => {
    expect(terms("L'acqua è l'acqua, quest'anno", { stop: 'it' })).toEqual(['acqua:2', 'anno:1']);
    expect(terms('The cat and the dog', { stop: 'en' })).toEqual(['cat:1', 'dog:1']);
    expect(run('il cane e il gatto', { stop: 'auto' }).lang).toBe('it');
  });

  it('conta totali, diverse, hapax e percentuali', () => {
    const r = run('uno due due tre tre tre');
    expect([r.totalWords, r.distinctWords, r.hapaxWords]).toEqual([6, 3, 1]);
    expect(r.terms[0]).toEqual({ term: 'tre', count: 3, percent: 50 });
    expect(terms('uno due due', { show: 'hapax' })).toEqual(['uno:1']);
    expect(terms('uno due due', { show: 'repeated' })).toEqual(['due:2']);
  });

  it('maiuscole, lunghezza minima, esclusioni e numeri', () => {
    expect(terms('Rosa rosa', { caseSensitive: true })).toEqual(['rosa:1', 'Rosa:1']);
    expect(terms('a bb ccc', { minLength: 2 })).toEqual(['bb:1', 'ccc:1']);
    expect(terms('uno due tre', { exclude: 'Uno, tre' })).toEqual(['due:1']);
    expect(terms('nel 2024 costa 3,50 euro', { numbers: false })).toEqual(['costa:1', 'euro:1', 'nel:1']);
    expect(terms('costa 3,50', {})).toContain('3,50:1');
    expect(terms('e-mail e perche\u0301 perch\u00e9')).toEqual(['perch\u00e9:2', 'e:1', 'e-mail:1']);
  });

  it('testo vuoto', () => {
    expect(run('  \n ')).toEqual({ lang: null, totalWords: 0, distinctWords: 0, hapaxWords: 0, terms: [] });
  });
});

describe('coppie e terne', () => {
  it('non scavalcano punteggiatura, righe vuote e numeri esclusi', () => {
    expect(terms('rosso fuoco. Fuoco rosso,\n\nverde mare 3 monti', { size: 2, numbers: false })).toEqual(['fuoco rosso:1', 'rosso fuoco:1', 'verde mare:1']);
  });

  it('un a capo semplice non interrompe la frase', () => {
    expect(terms('carta\ndi credito', { size: 3 })).toEqual(['carta di credito:1']);
  });

  it('le parole vuote contano solo agli estremi', () => {
    const r = run('la carta di credito e la carta di credito', { size: 3, stop: 'it' });
    expect(r.terms).toEqual([{ term: 'carta di credito', count: 2, percent: (2 / 7) * 100 }]);
  });

  it("ricompone l'apostrofo", () => {
    expect(terms("bere l'acqua", { size: 3 })).toEqual(["bere l'acqua:1"]);
  });
});

describe('CSV', () => {
  it('separatore e decimali secondo la lingua', () => {
    const list = [{ term: '3,50', count: 1, percent: 100 / 3 }];
    expect(toCsv(list, ['parola', 'volte', '%'], ';')).toBe('parola;volte;%\r\n3,50;1;33,33\r\n');
    expect(toCsv(list, ['word', 'count', '%'], ',')).toBe('word,count,%\r\n"3,50",1,33.33\r\n');
  });
});
