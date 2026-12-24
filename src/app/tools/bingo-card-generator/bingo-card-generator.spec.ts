// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument } from 'pdf-lib';
import {
  MAX_ITEMS, bingo75Card, buildCards, neededItems, parseItems, rng, tombolaSeries, wordCard, type CardOptions,
} from './bingo-card-generator';
import { buildCardsPdf, fitText } from './bingo-card-generator-pdf';

const numbers = (cells: string[]) => cells.filter(Boolean).map(Number);
const column = (cells: string[], cols: number, c: number) => numbers(cells.filter((_, i) => i % cols === c));
const ITEMS = Array.from({ length: 30 }, (_, i) => `voce ${i + 1}`);
const options: CardOptions = { mode: 'words', seed: 1, count: 10, size: 5, freeCenter: true, items: ITEMS };

describe('tombola', () => {
  it('rispetta le regole della cartella e copre 1-90 con ogni serie', () => {
    for (let seed = 0; seed < 300; seed++) {
      const series = tombolaSeries(rng(seed));
      expect(series).toHaveLength(6);
      expect(series.flatMap((c) => numbers(c.cells)).sort((a, b) => a - b)).toEqual(Array.from({ length: 90 }, (_, i) => i + 1));
      for (const card of series) {
        for (let r = 0; r < 3; r++) expect(numbers(card.cells.slice(r * 9, r * 9 + 9))).toHaveLength(5);
        for (let c = 0; c < 9; c++) {
          const col = column(card.cells, 9, c);
          expect(col.length).toBeGreaterThanOrEqual(1);
          expect(col.length).toBeLessThanOrEqual(3);
          expect(col).toEqual([...col].sort((a, b) => a - b));
          for (const n of col) expect(Math.min(8, Math.floor(n / 10))).toBe(c);
        }
      }
    }
  });

  it('crea 6 cartelle per serie, ripetibili con il seme', () => {
    const o: CardOptions = { ...options, mode: 'tombola', count: 3 };
    expect(buildCards(o)).toHaveLength(18);
    expect(buildCards(o)).toEqual(buildCards(o));
    expect(buildCards({ ...o, seed: 2 })).not.toEqual(buildCards(o));
  });
});

describe('bingo', () => {
  it('mette ogni colonna nel suo intervallo, senza ripetizioni', () => {
    const card = bingo75Card(rng(3), true);
    expect(card.free).toBe(12);
    expect(card.cells[12]).toBe('');
    expect(new Set(numbers(card.cells)).size).toBe(24);
    for (let c = 0; c < 5; c++) for (const n of column(card.cells, 5, c)) expect(Math.ceil(n / 15)).toBe(c + 1);
    expect(numbers(bingo75Card(rng(3), false).cells)).toHaveLength(25);
  });

  it('usa voci diverse e la casella libera solo nelle griglie dispari', () => {
    expect(wordCard(ITEMS, 4, true, rng(1)).free).toBe(-1);
    const card = wordCard(ITEMS, 5, true, rng(1));
    expect(card.free).toBe(12);
    expect(new Set(card.cells.filter(Boolean)).size).toBe(24);
    expect(neededItems(3, true)).toBe(8);
    expect(neededItems(4, true)).toBe(16);
  });

  it('non dà cartelle se le voci sono poche e non le ripete se bastano', () => {
    expect(buildCards({ ...options, items: ITEMS.slice(0, 23) })).toEqual([]);
    const cards = buildCards({ ...options, items: ITEMS.slice(0, 24) });
    expect(new Set(cards.map((c) => c.cells.join())).size).toBe(10);
  });

  it('legge le voci togliendo doppioni, troppo lunghe ed eccedenze', () => {
    expect(parseItems(' Mela \nmela\n\n' + 'x'.repeat(41))).toEqual({ items: ['Mela'], duplicates: 1, tooLong: 1, tooMany: 0 });
    expect(parseItems(Array.from({ length: MAX_ITEMS + 2 }, (_, i) => `v${i}`).join('\n')).tooMany).toBe(2);
  });
});

describe('PDF', () => {
  it('riduce il corpo finché il testo sta nella casella', () => {
    const measure = (s: string, size: number) => s.length * size * 0.5;
    expect(fitText('abcd', 100, 40, 10, measure)).toEqual({ size: 10, lines: ['abcd'] });
    expect(fitText('uno due', 20, 40, 10, measure)).toEqual({ size: 10, lines: ['uno', 'due'] });
    expect(fitText('a'.repeat(30), 20, 40, 10, measure)).toEqual({ size: 4, lines: ['a'.repeat(10), 'a'.repeat(10), 'a'.repeat(10)] });
  });

  it('crea tante pagine quante servono', async () => {
    const cards = buildCards({ ...options, mode: 'tombola', count: 2 });
    const bytes = await buildCardsPdf({ format: 'a4', cards, perPage: 6, caption: (i) => `Cartella ${i} 中`, freeLabel: 'LIBERA', heads: null, wide: true });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
    const words = await buildCardsPdf({ format: 'letter', cards: buildCards(options), perPage: 4, caption: String, freeLabel: 'FREE', heads: null, wide: false });
    expect((await PDFDocument.load(words)).getPageCount()).toBe(3);
  });
});
