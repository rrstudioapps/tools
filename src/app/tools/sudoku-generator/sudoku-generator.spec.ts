// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DIFFICULTIES, conflicts, formatGrid, generate, parseGrid, seededRandom, solvableBySingles, solve } from './sudoku-generator';

// Esempio di Wikipedia (voce «Sudoku»), con la sua soluzione pubblicata
const WIKI = '53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79';
const WIKI_SOLUTION = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
// Schema di Arto Inkala: non si risolve con le sole tecniche di base
const INKALA = '8..........36......7..9.2...5...7.......457.....1...3...1....68..85...1..9....4..';

describe('sudoku', () => {
  it('risolve lo schema noto con soluzione unica', () => {
    const r = solve(parseGrid(WIKI)!);
    expect(r.count).toBe(1);
    expect(formatGrid(r.solution!)).toBe(WIKI_SOLUTION);
    expect(solvableBySingles(parseGrid(WIKI)!)).toBe(true);
  });

  it('riconosce uno schema difficile', () => {
    expect(solve(parseGrid(INKALA)!).count).toBe(1);
    expect(solvableBySingles(parseGrid(INKALA)!)).toBe(false);
  });

  it('segnala più soluzioni, nessuna soluzione, conflitti e limite di ricerca', () => {
    expect(solve(new Array(81).fill(0)).count).toBe(2);
    const bad = parseGrid(WIKI)!;
    bad[2] = 5;
    expect([...conflicts(bad)]).toEqual([0, 2]);
    expect(solve(bad).count).toBe(0);
    // senza cifre ripetute ma impossibile: la cella 9 della prima riga non ha candidati
    const dead = parseGrid('12345678.' + '........9' + '.'.repeat(63))!;
    expect(conflicts(dead).size).toBe(0);
    expect(solve(dead)).toMatchObject({ count: 0, aborted: false });
    expect(solve(parseGrid(INKALA)!, 2, undefined, 3).aborted).toBe(true);
  });

  it('legge le griglie incollate e rifiuta quelle sbagliate', () => {
    expect(parseGrid(WIKI.replaceAll('.', '0'))).toEqual(parseGrid(WIKI));
    expect(parseGrid(WIKI.match(/.{9}/g)!.join('\n'))).toEqual(parseGrid(WIKI));
    expect(parseGrid(WIKI.slice(1))).toBeNull();
    expect(parseGrid('x' + WIKI.slice(1))).toBeNull();
  });

  it('il seme rende ripetibile la sequenza', () => {
    const a = seededRandom('abc');
    const b = seededRandom('abc');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it.each(DIFFICULTIES)('genera schemi %s unici, simmetrici e ripetibili', (level) => {
    for (const seed of ['uno', 'due', 'tre']) {
      const p = generate(seed, level);
      expect(generate(seed, level)).toEqual(p);
      const r = solve(p.puzzle);
      expect(r.count).toBe(1);
      expect(r.solution).toEqual(p.solution);
      expect(p.puzzle.filter(Boolean).length).toBe(p.clues);
      expect(p.puzzle.every((v, i) => !v === !p.puzzle[80 - i])).toBe(true);
      expect(solvableBySingles(p.puzzle)).toBe(level !== 'hard');
      if (level === 'easy') expect(p.clues).toBeLessThanOrEqual(40);
    }
    expect(generate('uno', level).puzzle).not.toEqual(generate('due', level).puzzle);
  });
});

describe('sudoku in PDF', () => {
  it('impagina gli schemi e le soluzioni', async () => {
    const { buildSudokuPdf } = await import('./sudoku-generator-pdf');
    const { PDFDocument } = await import('pdf-lib');
    const sheet = { label: 'Sudoku ☃', puzzle: parseGrid(WIKI)!, solution: parseGrid(WIKI_SOLUTION)! };
    const sheets = Array.from({ length: 7 }, () => sheet);
    const bytes = await buildSudokuPdf({ title: 'Sudoku', solutionsTitle: 'Soluzioni', sheets, perPage: 4, solutions: true });
    // 7 schemi a 4 per pagina (2 pagine) e soluzioni a 6 per pagina (2 pagine)
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(4);
    const one = await buildSudokuPdf({ title: 'Sudoku', solutionsTitle: 'Soluzioni', sheets: [sheet], perPage: 1, solutions: false });
    expect((await PDFDocument.load(one)).getPageCount()).toBe(1);
  });
});
