// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Logica pura di crucipuzzle e cruciverba: lettura dell'elenco, disposizione con seme, testo semplice. */

export const MAX_WORDS = 60;
export const MIN_LEN = 2;
export const MAX_LEN = 20;
export const MIN_SIZE = 6;
export const MAX_SIZE = 25;
export const MAX_SEED = 999_999;
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface Entry {
  /** Lettere A-Z, come vanno nella griglia. */
  word: string;
  /** Come l'ha scritta l'utente. */
  display: string;
  clue: string;
}
export type IssueCode = 'chars' | 'short' | 'long' | 'duplicate' | 'tooMany';
export interface Issue {
  line: number;
  code: IssueCode;
}

/** Maiuscole senza accenti, spazi, apostrofi e trattini; `null` se restano caratteri diversi da A-Z. */
export function normalizeWord(raw: string): string | null {
  const word = raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[\s'’‘-]/g, '');
  return /^[A-Z]*$/.test(word) ? word : null;
}

/** Una parola per riga, con definizione facoltativa dopo `:`, `=`, `;` o tabulazione. */
export function parseEntries(text: string): { entries: Entry[]; issues: Issue[] } {
  const entries: Entry[] = [];
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    if (!raw.trim()) continue;
    const cut = raw.search(/[:=;\t]/);
    const display = (cut < 0 ? raw : raw.slice(0, cut)).trim();
    const clue = cut < 0 ? '' : raw.slice(cut + 1).trim().slice(0, 200);
    const word = normalizeWord(display);
    const code: IssueCode | null =
      word === null ? 'chars'
      : word.length < MIN_LEN ? 'short'
      : word.length > MAX_LEN ? 'long'
      : seen.has(word) ? 'duplicate'
      : entries.length >= MAX_WORDS ? 'tooMany'
      : null;
    if (code || word === null) {
      issues.push({ line: i + 1, code: code ?? 'chars' });
      continue;
    }
    seen.add(word);
    entries.push({ word, display, clue });
  }
  return { entries, issues };
}

/** Generatore deterministico (mulberry32): stesso seme, stesso schema. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(items: readonly T[], rnd: () => number): T => items[Math.floor(rnd() * items.length)];

type Dir = readonly [number, number];
const ALL_DIRS: readonly Dir[] = [[1, 0], [0, 1], [1, 1], [1, -1], [-1, 0], [0, -1], [-1, -1], [-1, 1]];
export const DIRS: Record<Difficulty, readonly Dir[]> = {
  easy: ALL_DIRS.slice(0, 2),
  medium: ALL_DIRS.slice(0, 4),
  hard: ALL_DIRS,
};

export interface Position {
  x: number;
  y: number;
  dx: number;
  dy: number;
}
export interface WordSearch {
  size: number;
  /** Righe concatenate. */
  letters: string[];
  /** Celle occupate dalle parole nascoste. */
  used: boolean[];
  placed: (Entry & Position)[];
  unplaced: Entry[];
}

/** Quante volte la parola si legge nella griglia, in tutte le otto direzioni. */
export function occurrences(letters: readonly string[], size: number, word: string): number {
  let count = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      for (const [dx, dy] of ALL_DIRS) {
        const endX = x + dx * (word.length - 1);
        const endY = y + dy * (word.length - 1);
        if (endX < 0 || endY < 0 || endX >= size || endY >= size) continue;
        let i = 0;
        while (i < word.length && letters[(y + dy * i) * size + x + dx * i] === word[i]) i++;
        if (i === word.length) count++;
      }
    }
  }
  return count;
}

function placeAll(entries: readonly Entry[], size: number, dirs: readonly Dir[], rnd: () => number) {
  const grid = new Array<string>(size * size).fill('');
  const placed: (Entry & Position)[] = [];
  const unplaced: Entry[] = [];
  for (const e of [...entries].sort((a, b) => b.word.length - a.word.length)) {
    const spots: Position[] = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        for (const [dx, dy] of dirs) {
          const endX = x + dx * (e.word.length - 1);
          const endY = y + dy * (e.word.length - 1);
          if (endX < 0 || endY < 0 || endX >= size || endY >= size) continue;
          let fresh = 0;
          let i = 0;
          for (; i < e.word.length; i++) {
            const cell = grid[(y + dy * i) * size + x + dx * i];
            if (!cell) fresh++;
            else if (cell !== e.word[i]) break;
          }
          // almeno una casella nuova: una parola non può coincidere con il tratto di un'altra
          if (i === e.word.length && fresh > 0) spots.push({ x, y, dx, dy });
        }
      }
    }
    if (!spots.length) {
      unplaced.push(e);
      continue;
    }
    const at = pick(spots, rnd);
    [...e.word].forEach((ch, i) => (grid[(at.y + at.dy * i) * size + at.x + at.dx * i] = ch));
    placed.push({ ...e, ...at });
  }
  return { grid, placed, unplaced };
}

/** Quante parole, incrociandosi, si leggono anche altrove (non contano quelle contenute in un'altra parola dell'elenco). */
function accidental({ grid, placed }: { grid: readonly string[]; placed: readonly Entry[] }, size: number): number {
  return placed.filter(({ word }) => {
    const reversed = [...word].reverse().join('');
    const expected = placed.reduce((n, q) => n + substrings(q.word, word) + substrings(q.word, reversed), 0);
    return occurrences(grid, size, word) > expected;
  }).length;
}
function substrings(text: string, part: string): number {
  let n = 0;
  for (let i = text.indexOf(part); i >= 0; i = text.indexOf(part, i + 1)) n++;
  return n;
}

/** Crucipuzzle quadrato. `size` 0 = lato scelto in automatico (si allarga finché entrano tutte le parole). */
export function buildWordSearch(entries: readonly Entry[], difficulty: Difficulty, size: number, seed: number): WordSearch {
  const rnd = rng(seed);
  const dirs = DIRS[difficulty];
  const total = entries.reduce((n, e) => n + e.word.length, 0);
  const longest = entries.reduce((n, e) => Math.max(n, e.word.length), 0);
  let side = size || Math.min(MAX_SIZE, Math.max(8, longest, Math.ceil(Math.sqrt(total * 1.6))));
  let result = placeAll(entries, side, dirs, rnd);
  let repeats = accidental(result, side);
  for (let attempt = 1; (result.unplaced.length && attempt < 40) || (repeats && attempt < 20); attempt++) {
    if (!size && result.unplaced.length && attempt % 3 === 0) side = Math.min(MAX_SIZE, side + 1);
    const next = placeAll(entries, side, dirs, rnd);
    const nextRepeats = accidental(next, side);
    const better = next.unplaced.length - result.unplaced.length || nextRepeats - repeats;
    if (better < 0) [result, repeats] = [next, nextRepeats];
  }
  const finalSide = Math.round(Math.sqrt(result.grid.length));
  // Le lettere di riempimento non devono formare una seconda copia di una parola: si confronta con la griglia senza riempimento.
  const expected = result.placed.map((p) => occurrences(result.grid, finalSide, p.word));
  const pool = result.placed.map((p) => p.word).join('') + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let letters = result.grid;
  for (let attempt = 0; attempt < 50; attempt++) {
    letters = result.grid.map((c) => c || pool[Math.floor(rnd() * pool.length)]);
    if (result.placed.every((p, i) => occurrences(letters, finalSide, p.word) === expected[i])) break;
  }
  return { size: finalSide, letters, used: result.grid.map(Boolean), placed: result.placed, unplaced: result.unplaced };
}

export type Across = 'across' | 'down';
export interface CrossWord extends Entry {
  x: number;
  y: number;
  dir: Across;
  number: number;
}
export interface Crossword {
  width: number;
  height: number;
  /** Righe concatenate; `''` = casella nera (fuori schema). */
  letters: string[];
  numbers: number[];
  placed: CrossWord[];
  unplaced: Entry[];
}

interface Slot {
  x: number;
  y: number;
  dir: Across;
}
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const key = (x: number, y: number) => `${x},${y}`;
type Cells = Map<string, { ch: string; across: boolean; down: boolean }>;

/** Caselle incrociate se la parola sta in quel posto secondo le regole del cruciverba, altrimenti `null`. */
function crossings(cells: Cells, word: string, s: Slot): number | null {
  const dx = s.dir === 'across' ? 1 : 0;
  const dy = 1 - dx;
  if (cells.has(key(s.x - dx, s.y - dy)) || cells.has(key(s.x + dx * word.length, s.y + dy * word.length))) return null;
  let crossed = 0;
  for (let i = 0; i < word.length; i++) {
    const x = s.x + dx * i;
    const y = s.y + dy * i;
    const cell = cells.get(key(x, y));
    if (cell) {
      if (cell.ch !== word[i] || cell[s.dir]) return null;
      crossed++;
    } else if (cells.has(key(x + dy, y + dx)) || cells.has(key(x - dy, y - dx))) {
      return null; // parole parallele attaccate formerebbero sequenze senza definizione
    }
  }
  return crossed;
}

const grow = (box: Box, word: string, s: Slot): Box => ({
  x0: Math.min(box.x0, s.x),
  y0: Math.min(box.y0, s.y),
  x1: Math.max(box.x1, s.x + (s.dir === 'across' ? word.length - 1 : 0)),
  y1: Math.max(box.y1, s.y + (s.dir === 'down' ? word.length - 1 : 0)),
});
const area = (b: Box) => (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1);
/** Forma preferita: quasi quadrata, per stare bene sulla pagina. */
const cost = (b: Box) => area(b) + 4 * Math.abs(b.x1 - b.x0 - (b.y1 - b.y0));

function attemptCrossword(order: readonly Entry[], rnd: () => number) {
  const cells: Cells = new Map();
  const placed: (Entry & Slot)[] = [];
  let box: Box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  let crossed = 0;
  const put = (e: Entry, s: Slot) => {
    [...e.word].forEach((ch, i) => {
      const k = key(s.x + (s.dir === 'across' ? i : 0), s.y + (s.dir === 'down' ? i : 0));
      const cell = cells.get(k) ?? { ch, across: false, down: false };
      cell[s.dir] = true;
      cells.set(k, cell);
    });
    box = grow(box, e.word, s);
    placed.push({ ...e, ...s });
  };
  let pending = [...order];
  const first = pending.shift();
  if (first) put(first, { x: 0, y: 0, dir: 'across' });
  let progress = true;
  while (pending.length && progress) {
    progress = false;
    const rest: Entry[] = [];
    for (const e of pending) {
      let best: { slot: Slot; crossed: number; score: number } | null = null;
      for (const [k, cell] of cells) {
        if (cell.across && cell.down) continue;
        const [cx, cy] = k.split(',').map(Number);
        const dir: Across = cell.across ? 'down' : 'across';
        for (let i = 0; i < e.word.length; i++) {
          if (e.word[i] !== cell.ch) continue;
          const slot: Slot = { x: cx - (dir === 'across' ? i : 0), y: cy - (dir === 'down' ? i : 0), dir };
          const next = grow(box, e.word, slot);
          if (next.x1 - next.x0 >= MAX_SIZE || next.y1 - next.y0 >= MAX_SIZE) continue;
          const n = crossings(cells, e.word, slot);
          if (n === null) continue;
          const score = n * 40 - cost(next) + rnd() * 10;
          if (!best || score > best.score) best = { slot, crossed: n, score };
        }
      }
      if (best) {
        put(e, best.slot);
        crossed += best.crossed;
        progress = true;
      } else {
        rest.push(e);
      }
    }
    pending = rest;
  }
  return { cells, placed, unplaced: pending, box, crossed };
}

/** Cruciverba: si provano più ordini e si tiene quello con più parole, più incroci e forma più compatta. */
export function buildCrossword(entries: readonly Entry[], seed: number, attempts = 30): Crossword {
  const rnd = rng(seed);
  const sorted = [...entries].sort((a, b) => b.word.length - a.word.length);
  let best = attemptCrossword(sorted, rnd);
  const score = (r: typeof best) => r.placed.length * 100_000 + r.crossed * 100 - cost(r.box);
  for (let i = 1; i < attempts; i++) {
    const order = sorted
      .map((e) => ({ e, k: e.word.length + rnd() * 6 }))
      .sort((a, b) => b.k - a.k)
      .map((o) => o.e);
    const next = attemptCrossword(order, rnd);
    if (score(next) > score(best)) best = next;
  }
  if (!best.placed.length) return { width: 0, height: 0, letters: [], numbers: [], placed: [], unplaced: [...entries] };
  const { x0, y0 } = best.box;
  const width = best.box.x1 - x0 + 1;
  const height = best.box.y1 - y0 + 1;
  const letters = new Array<string>(width * height).fill('');
  for (const [k, cell] of best.cells) {
    const [x, y] = k.split(',').map(Number);
    letters[(y - y0) * width + x - x0] = cell.ch;
  }
  const numbers = new Array<number>(width * height).fill(0);
  let count = 0;
  const placed = best.placed
    .map((p) => ({ ...p, x: p.x - x0, y: p.y - y0 }))
    .sort((a, b) => a.y - b.y || a.x - b.x || (a.dir === 'across' ? -1 : 1))
    .map((p) => {
      const at = p.y * width + p.x;
      numbers[at] ||= ++count;
      return { ...p, number: numbers[at] };
    });
  return { width, height, letters, numbers, placed, unplaced: best.unplaced };
}

/** Griglia in testo semplice: lettere separate da spazi, `.` per le caselle fuori schema. */
export function gridText(letters: readonly string[], width: number): string {
  const rows: string[] = [];
  for (let i = 0; i < letters.length; i += width) rows.push(letters.slice(i, i + width).map((c) => c || '.').join(' '));
  return rows.join('\n');
}
