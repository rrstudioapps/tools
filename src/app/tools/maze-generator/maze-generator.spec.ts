// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  generateMaze, mazeSvg, neighbours, ringSizes, solutionPath, wallsPath, type Difficulty, type Maze, type MazeOptions, type Shape,
} from './maze-generator';

const base: MazeOptions = { shape: 'rect', cols: 12, rows: 9, rings: 8, difficulty: 'medium', seed: 7 };

/** Conta i percorsi semplici tra due caselle (in un labirinto perfetto è sempre 1). */
function countPaths(m: Maze): number {
  const adj = neighbours(m.cells.length, m.walls, m.passages);
  let found = 0;
  const stack: [number, number][] = [[m.start, -1]];
  let steps = 0;
  while (stack.length > 0) {
    const [at, from] = stack.pop()!;
    if (++steps > m.cells.length * 2) throw new Error('ciclo');
    if (at === m.goal) found++;
    for (const [next] of adj[at]) if (next !== from) stack.push([next, at]);
  }
  return found;
}

function check(m: Maze): void {
  // albero ricoprente: N-1 passaggi e tutte le caselle raggiungibili, quindi connesso e senza cicli
  expect(m.passages.size).toBe(m.cells.length - 1);
  const adj = neighbours(m.cells.length, m.walls, m.passages);
  const seen = new Set([0]);
  for (const c of seen) for (const [next] of adj[c]) seen.add(next);
  expect(seen.size).toBe(m.cells.length);
  expect(countPaths(m)).toBe(1);
  expect(m.path[0]).toBe(m.start);
  expect(m.path[m.path.length - 1]).toBe(m.goal);
  expect(new Set(m.path).size).toBe(m.path.length);
  for (let i = 1; i < m.path.length; i++) expect(adj[m.path[i - 1]].some(([n]) => n === m.path[i])).toBe(true);
  for (const g of m.gaps) expect(m.walls[g].b).toBe(-1);
}

describe('labirinto', () => {
  for (const shape of ['rect', 'circle'] as Shape[]) {
    for (const difficulty of ['easy', 'medium', 'hard'] as Difficulty[]) {
      it(`è perfetto e ha una sola soluzione: ${shape}, ${difficulty}`, () => {
        for (let seed = 0; seed < 8; seed++) check(generateMaze({ ...base, shape, difficulty, seed }));
      });
    }
  }

  it('regge le dimensioni minime e massime', () => {
    check(generateMaze({ ...base, cols: 5, rows: 5 }));
    check(generateMaze({ ...base, cols: 60, rows: 80, difficulty: 'hard' }));
    check(generateMaze({ ...base, shape: 'circle', rings: 3 }));
    check(generateMaze({ ...base, shape: 'circle', rings: 30 }));
  });

  it('con lo stesso seme è identico, con un altro cambia', () => {
    for (const shape of ['rect', 'circle'] as Shape[]) {
      const a = mazeSvg(generateMaze({ ...base, shape }), true);
      expect(mazeSvg(generateMaze({ ...base, shape }), true)).toBe(a);
      expect(mazeSvg(generateMaze({ ...base, shape, seed: 8 }), true)).not.toBe(a);
    }
  });

  it('nel rettangolo ha le pareti attese ed entrata e uscita opposte', () => {
    const m = generateMaze(base);
    expect(m.walls).toHaveLength(2 * 12 * 9 + 12 + 9);
    expect(m.gaps.map((g) => m.walls[g].side)).toEqual([{ line: [0, 0, 1, 0] }, { line: [11, 9, 12, 9] }]);
    // pareti disegnate: tutte meno i passaggi e le due aperture
    expect(wallsPath(m).match(/M/g)).toHaveLength(m.walls.length - m.passages.size - 2);
  });

  it('nel cerchio divide gli anelli in multipli e arriva al centro', () => {
    const sizes = ringSizes(8);
    expect(sizes.slice(0, 3)).toEqual([1, 6, 12]);
    for (let r = 2; r < sizes.length; r++) expect(sizes[r] % sizes[r - 1]).toBe(0);
    const m = generateMaze({ ...base, shape: 'circle' });
    expect(m.cells).toHaveLength(sizes.reduce((a, b) => a + b, 0));
    expect(m.goal).toBe(0);
    expect(m.gaps).toHaveLength(1);
    expect(m.walls.filter((w) => w.b < 0)).toHaveLength(sizes[7]);
    expect(solutionPath(m)).not.toMatch(/NaN|undefined/);
    expect(wallsPath(m)).not.toMatch(/NaN|undefined/);
  });

  it('la soluzione compare nell’SVG solo se richiesta', () => {
    const m = generateMaze(base);
    expect(mazeSvg(m, false)).not.toContain('stroke-dasharray');
    expect(mazeSvg(m, true)).toContain(solutionPath(m));
  });
});
