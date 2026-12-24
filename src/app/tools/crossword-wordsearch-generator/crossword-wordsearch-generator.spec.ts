// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument } from 'pdf-lib';
import {
  DIRS, MAX_LEN, MAX_WORDS, buildCrossword, buildWordSearch, gridText, normalizeWord, occurrences, parseEntries,
  type Crossword, type Entry,
} from './crossword-wordsearch-generator';
import { buildPuzzlePdf, wrapText } from './crossword-wordsearch-generator-pdf';

const WORDS = 'gatto\ncane\ncavallo\ntigre\nbalena\npanda\nrana\naquila';
const entries = (text = WORDS): Entry[] => parseEntries(text).entries;

/** Tutte le sequenze di almeno due lettere in riga e in colonna. */
function runs(c: Crossword): string[] {
  const lines: string[] = [];
  const at = (x: number, y: number) => c.letters[y * c.width + x] || ' ';
  for (let y = 0; y < c.height; y++) lines.push(Array.from({ length: c.width }, (_, x) => at(x, y)).join(''));
  for (let x = 0; x < c.width; x++) lines.push(Array.from({ length: c.height }, (_, y) => at(x, y)).join(''));
  return lines.flatMap((l) => l.split(' ')).filter((r) => r.length > 1);
}

describe('lettura dell\'elenco', () => {
  it('toglie accenti, spazi, apostrofi e trattini', () => {
    expect(normalizeWord("città d'oro")).toBe('CITTADORO');
    expect(normalizeWord('e-mail')).toBe('EMAIL');
    expect(normalizeWord('straße')).toBe('STRASSE');
    expect(normalizeWord('r2d2')).toBeNull();
  });

  it('separa la definizione al primo separatore', () => {
    expect(entries('Gatto: fa le fusa: sempre\ncane = abbaia\nrana\tsalta').map((e) => [e.word, e.clue])).toEqual([
      ['GATTO', 'fa le fusa: sempre'],
      ['CANE', 'abbaia'],
      ['RANA', 'salta'],
    ]);
  });

  it('segnala righe non valide, doppie e in eccesso', () => {
    const { issues } = parseEntries(`ab1\na\n\n${'a'.repeat(MAX_LEN + 1)}\nsole\nSOLE`);
    expect(issues).toEqual([
      { line: 1, code: 'chars' },
      { line: 2, code: 'short' },
      { line: 4, code: 'long' },
      { line: 6, code: 'duplicate' },
    ]);
    const many = Array.from({ length: MAX_WORDS + 1 }, (_, i) => `aa${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))}`);
    expect(parseEntries(many.join('\n')).issues).toEqual([{ line: MAX_WORDS + 1, code: 'tooMany' }]);
  });
});

describe('crucipuzzle', () => {
  it('nasconde ogni parola nella posizione indicata e nelle direzioni della difficoltà', () => {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      for (const seed of [0, 1, 99, 123456]) {
        const p = buildWordSearch(entries(), difficulty, 0, seed);
        expect(p.unplaced).toEqual([]);
        expect(p.letters).toHaveLength(p.size * p.size);
        for (const w of p.placed) {
          expect(DIRS[difficulty].some(([dx, dy]) => dx === w.dx && dy === w.dy)).toBe(true);
          expect([...w.word].map((_, i) => p.letters[(w.y + w.dy * i) * p.size + w.x + w.dx * i]).join('')).toBe(w.word);
          expect(occurrences(p.letters, p.size, w.word)).toBe(1);
        }
      }
    }
  });

  it('è ripetibile con lo stesso seme', () => {
    expect(buildWordSearch(entries(), 'hard', 0, 7)).toEqual(buildWordSearch(entries(), 'hard', 0, 7));
    expect(buildWordSearch(entries(), 'hard', 0, 7).letters).not.toEqual(buildWordSearch(entries(), 'hard', 0, 8).letters);
  });

  it('elenca le parole che non entrano in una griglia fissa', () => {
    const p = buildWordSearch(entries('precipitevolissimo\nape'), 'easy', 6, 1);
    expect(p.size).toBe(6);
    expect(p.unplaced.map((e) => e.word)).toEqual(['PRECIPITEVOLISSIMO']);
  });

  it('conta le occorrenze in tutte le direzioni', () => {
    expect(occurrences(['A', 'B', 'B', 'A'], 2, 'AB')).toBe(4);
    expect(occurrences(['A', 'B', 'C', 'D'], 2, 'DA')).toBe(1);
  });
});

describe('cruciverba', () => {
  it('non crea sequenze di lettere estranee alle parole inserite', () => {
    for (const seed of [1, 2, 3, 50, 999]) {
      const c = buildCrossword(entries(), seed);
      expect(c.placed.length + c.unplaced.length).toBe(8);
      expect(c.placed.length).toBeGreaterThanOrEqual(6);
      expect(runs(c).sort()).toEqual(c.placed.map((p) => p.word).sort());
    }
  });

  it('numera le caselle iniziali in ordine di lettura', () => {
    const c = buildCrossword(entries(), 1);
    const starts = [...new Set(c.placed.map((p) => p.y * c.width + p.x))].sort((a, b) => a - b);
    expect(starts.map((i) => c.numbers[i])).toEqual(starts.map((_, i) => i + 1));
    for (const p of c.placed) expect(p.number).toBe(c.numbers[p.y * c.width + p.x]);
  });

  it('lascia fuori le parole senza lettere in comune', () => {
    const c = buildCrossword(entries('aaa\nbbb'), 1);
    expect(c.placed).toHaveLength(1);
    expect(c.unplaced).toHaveLength(1);
  });

  it('gestisce l\'elenco vuoto', () => {
    expect(buildCrossword([], 1)).toMatchObject({ width: 0, placed: [] });
  });

  it('scrive la griglia in testo', () => {
    expect(gridText(['A', 'B', '', 'C'], 2)).toBe('A B\n. C');
  });
});

describe('PDF', () => {
  it('va a capo e taglia le parole più lunghe della colonna', () => {
    const fits = (s: string) => s.length <= 5;
    expect(wrapText('uno due abcdefghij', fits)).toEqual(['uno', 'due', 'abcde', 'fghij']);
  });

  it('crea la pagina del gioco, quelle delle definizioni e la soluzione', async () => {
    const base = {
      format: 'a4' as const,
      title: 'Prova 中文',
      solutionTitle: 'Soluzione',
      width: 2,
      height: 1,
      cells: [{ x: 0, y: 0, letter: 'A', number: 1, used: true }],
      kind: 'boxes' as const,
      solution: true,
    };
    const short = await PDFDocument.load(await buildPuzzlePdf({ ...base, sections: [{ heading: 'Orizzontali', items: ['1. prova'] }] }));
    expect(short.getPageCount()).toBe(2);
    const long = await PDFDocument.load(
      await buildPuzzlePdf({ ...base, sections: [{ heading: 'Orizzontali', items: Array.from({ length: 60 }, () => 'definizione lunga '.repeat(8)) }] }),
    );
    expect(long.getPageCount()).toBeGreaterThan(2);
  });
});
