// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Sudoku 9×9: generazione deterministica da un seme, soluzione a maschere di bit, controllo di unicità.

/** Griglia di 81 celle per righe; 0 = vuota. */
export type Grid = number[];
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

const ALL = 0x1ff;
/** Le 27 unità: righe, colonne, riquadri. */
const UNITS: number[][] = Array.from({ length: 27 }, (_, u) =>
  Array.from({ length: 9 }, (_, k) => {
    if (u < 9) return u * 9 + k;
    if (u < 18) return k * 9 + (u - 9);
    const b = u - 18;
    return (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3);
  }),
);
const PEERS: number[][] = Array.from({ length: 81 }, (_, i) => [
  ...new Set(UNITS.filter((u) => u.includes(i)).flat().filter((j) => j !== i)),
]);

const bitCount = (m: number): number => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};
const digitOf = (bit: number): number => 32 - Math.clz32(bit);
const candidates = (g: Grid, i: number): number => PEERS[i].reduce((m, j) => (g[j] ? m & ~(1 << (g[j] - 1)) : m), ALL);

/** Indici delle celle che ripetono una cifra nella stessa riga, colonna o riquadro. */
export function conflicts(g: Grid): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < 81; i++) if (g[i] && PEERS[i].some((j) => g[j] === g[i])) out.add(i);
  return out;
}

export interface SolveResult {
  /** Soluzioni trovate, fino a `limit`. */
  count: number;
  solution: Grid | null;
  /** Vero se la ricerca si è fermata per il limite di tentativi. */
  aborted: boolean;
}

/** Ricerca con ritorno: sceglie sempre la cella con meno candidati. Con `random` l'ordine delle cifre è casuale. */
export function solve(puzzle: Grid, limit = 2, random?: () => number, maxNodes = 500_000): SolveResult {
  const result: SolveResult = { count: 0, solution: null, aborted: false };
  if (conflicts(puzzle).size) return result;
  const g = [...puzzle];
  let nodes = 0;
  const step = (): void => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < 81 && bestCount > 1; i++) {
      if (g[i]) continue;
      const mask = candidates(g, i);
      const n = bitCount(mask);
      if (n === 0) return;
      if (n < bestCount) [best, bestMask, bestCount] = [i, mask, n];
    }
    if (best < 0) {
      result.count++;
      result.solution ??= [...g];
      return;
    }
    let digits: number[] = [];
    for (let m = bestMask; m; m &= m - 1) digits.push(digitOf(m & -m));
    if (random) digits = shuffle(digits, random);
    for (const d of digits) {
      if (++nodes > maxNodes) result.aborted = true;
      if (result.aborted || result.count >= limit) break;
      g[best] = d;
      step();
    }
    g[best] = 0;
  };
  step();
  return result;
}

/** Vero se la griglia si completa con le sole tecniche di base: unico candidato e unica posizione. */
export function solvableBySingles(puzzle: Grid): boolean {
  const g = [...puzzle];
  for (let progress = true; progress; ) {
    progress = false;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const m = candidates(g, i);
      if (m && !(m & (m - 1))) {
        g[i] = digitOf(m);
        progress = true;
      }
    }
    for (const unit of UNITS) {
      for (let d = 1; d <= 9; d++) {
        if (unit.some((i) => g[i] === d)) continue;
        const places = unit.filter((i) => !g[i] && candidates(g, i) & (1 << (d - 1)));
        if (places.length === 1) {
          g[places[0]] = d;
          progress = true;
        }
      }
    }
  }
  return g.every((v) => v > 0);
}

/** Generatore pseudocasuale a 32 bit (mulberry32) inizializzato con l'hash FNV-1a del testo. Non è crittografico. */
export function seededRandom(seed: string): () => number {
  let a = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 0x01000193);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface Puzzle {
  puzzle: Grid;
  solution: Grid;
  clues: number;
}

/** Numero di indizi sotto il quale non si toglie altro (facile e medio). */
const FLOOR: Record<Difficulty, number> = { easy: 40, medium: 30, hard: 0 };

/**
 * Schema con soluzione unica e indizi simmetrici. Facile e medio si risolvono con le tecniche di base,
 * difficile no. Lo stesso seme e la stessa difficoltà danno sempre lo stesso schema.
 */
export function generate(seed: string, difficulty: Difficulty): Puzzle {
  const random = seededRandom(`${difficulty}:${seed}`);
  for (let attempt = 0; attempt < 200; attempt++) {
    const solution = solve(new Array<number>(81).fill(0), 1, random).solution!;
    const puzzle = [...solution];
    let clues = 81;
    for (const i of shuffle(Array.from({ length: 41 }, (_, k) => k), random)) {
      if (clues <= FLOOR[difficulty]) break;
      const pair = i === 40 ? [40] : [i, 80 - i];
      for (const c of pair) puzzle[c] = 0;
      const keeps = difficulty === 'hard' ? solve(puzzle, 2).count === 1 : solvableBySingles(puzzle);
      if (keeps) clues -= pair.length;
      else for (const c of pair) puzzle[c] = solution[c];
    }
    if (difficulty !== 'hard' || !solvableBySingles(puzzle)) return { puzzle, solution, clues };
  }
  throw new Error('no puzzle');
}

/** Legge 81 caratteri (1-9, con 0, punto o trattino basso per le vuote); spazi e separatori di disegno sono ignorati. */
export function parseGrid(text: string): Grid | null {
  const clean = text.replace(/[\s|+-]/g, '');
  return /^[0-9._]{81}$/.test(clean) ? [...clean].map((c) => (c >= '1' && c <= '9' ? Number(c) : 0)) : null;
}

export const formatGrid = (g: Grid): string => g.map((v) => v || '.').join('');
