// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Logica pura delle cartelle: tombola italiana, bingo a 75 numeri e bingo di parole. */

export const MAX_SEED = 999_999;
export const MAX_SERIES = 20;
export const MAX_CARDS = 120;
export const MAX_ITEMS = 200;
export const MAX_ITEM_LENGTH = 40;
export const WORD_SIZES = [3, 4, 5] as const;
export type Mode = 'tombola' | 'bingo75' | 'words';

/** Cartella: caselle per righe; `''` = vuota; `free` = indice della casella libera (-1 se non c'è). */
export interface Card {
  rows: number;
  cols: number;
  cells: string[];
  free: number;
}

/** Generatore deterministico (mulberry32): stesso seme, stesse cartelle. */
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

/** Copia mescolata (Fisher-Yates). */
export function shuffled<T>(items: readonly T[], rnd: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** Decine della tombola: 1-9, 10-19, …, 70-79, 80-90. */
export const TOMBOLA_COLUMNS: readonly (readonly number[])[] = range(0, 8).map((c) => range(c === 0 ? 1 : c * 10, c === 8 ? 90 : c * 10 + 9));

/** Quanti numeri di ogni decina vanno in ciascuna delle 6 cartelle (da 1 a 3, 15 per cartella). */
function columnCounts(rnd: () => number): number[][] {
  for (;;) {
    const counts = range(1, 6).map(() => new Array<number>(9).fill(1));
    const need = new Array<number>(6).fill(6);
    let ok = true;
    // prima le decine con più numeri, che hanno meno margine
    const order = shuffled(range(0, 8), rnd).sort((a, b) => TOMBOLA_COLUMNS[b].length - TOMBOLA_COLUMNS[a].length);
    for (const col of order) {
      for (let k = TOMBOLA_COLUMNS[col].length - 6; k > 0 && ok; k--) {
        // le cartelle a cui mancano più numeri sono scelte più spesso
        const weights = need.map((n, card) => (counts[card][col] < 3 ? n ** 3 : 0));
        const total = weights.reduce((a, b) => a + b, 0);
        if (!total) {
          ok = false;
          break;
        }
        let r = rnd() * total;
        const card = weights.findIndex((w) => (r -= w) < 0);
        counts[card][col]++;
        need[card]--;
      }
    }
    if (ok) return counts;
  }
}

/** Distribuisce i numeri di una cartella su 3 righe da 5: le colonne più piene per prime, nelle righe più libere. */
function tombolaLayout(counts: readonly number[], rnd: () => number): boolean[][] {
  const left = [5, 5, 5];
  const mask = [0, 1, 2].map(() => new Array<boolean>(9).fill(false));
  for (const col of shuffled(range(0, 8), rnd).sort((a, b) => counts[b] - counts[a])) {
    const rows = shuffled([0, 1, 2], rnd).sort((a, b) => left[b] - left[a]);
    for (const row of rows.slice(0, counts[col])) {
      mask[row][col] = true;
      left[row]--;
    }
  }
  return mask;
}

/** Una serie di 6 cartelle che usa ogni numero da 1 a 90 una sola volta, crescente dall'alto in ogni colonna. */
export function tombolaSeries(rnd: () => number): Card[] {
  const counts = columnCounts(rnd);
  const pools = TOMBOLA_COLUMNS.map((c) => shuffled(c, rnd));
  return counts.map((cardCounts) => {
    const mask = tombolaLayout(cardCounts, rnd);
    const cells = new Array<string>(27).fill('');
    for (let col = 0; col < 9; col++) {
      const numbers = pools[col].splice(0, cardCounts[col]).sort((a, b) => a - b);
      for (let row = 0; row < 3; row++) if (mask[row][col]) cells[row * 9 + col] = String(numbers.shift());
    }
    return { rows: 3, cols: 9, cells, free: -1 };
  });
}

export const BINGO_HEADS = ['B', 'I', 'N', 'G', 'O'] as const;

/** Cartella 5×5: colonna B 1-15, I 16-30, N 31-45, G 46-60, O 61-75. */
export function bingo75Card(rnd: () => number, freeCenter: boolean): Card {
  const columns = range(0, 4).map((c) => shuffled(range(c * 15 + 1, c * 15 + 15), rnd).slice(0, 5));
  const cells = range(0, 24).map((i) => String(columns[i % 5][Math.floor(i / 5)]));
  if (freeCenter) cells[12] = '';
  return { rows: 5, cols: 5, cells, free: freeCenter ? 12 : -1 };
}

export function wordCard(items: readonly string[], size: number, freeCenter: boolean, rnd: () => number): Card {
  const free = freeCenter && size % 2 === 1 ? (size * size - 1) / 2 : -1;
  const chosen = shuffled(items, rnd);
  const cells = range(0, size * size - 1).map((i) => (i === free ? '' : (chosen.pop() ?? '')));
  return { rows: size, cols: size, cells, free };
}

/** Voci diverse (senza distinguere maiuscole), una per riga. */
export function parseItems(text: string): { items: string[]; duplicates: number; tooLong: number; tooMany: number } {
  const seen = new Set<string>();
  const items: string[] = [];
  let duplicates = 0;
  let tooLong = 0;
  let tooMany = 0;
  for (const line of text.split(/\r\n?|\n/)) {
    const item = line.trim().replace(/\s+/g, ' ');
    if (!item) continue;
    const id = item.toLocaleLowerCase();
    if (item.length > MAX_ITEM_LENGTH) tooLong++;
    else if (seen.has(id)) duplicates++;
    else if (items.length >= MAX_ITEMS) tooMany++;
    else {
      seen.add(id);
      items.push(item);
    }
  }
  return { items, duplicates, tooLong, tooMany };
}

export const neededItems = (size: number, freeCenter: boolean) => size * size - (freeCenter && size % 2 === 1 ? 1 : 0);

export interface CardOptions {
  mode: Mode;
  seed: number;
  /** Serie da 6 (tombola) o numero di cartelle (bingo). */
  count: number;
  size: number;
  freeCenter: boolean;
  items: readonly string[];
}

/** Tutte le cartelle richieste, diverse fra loro finché le combinazioni bastano; `[]` se le voci sono poche. */
export function buildCards(o: CardOptions): Card[] {
  const rnd = rng(o.seed);
  if (o.mode === 'tombola') return range(1, o.count).flatMap(() => tombolaSeries(rnd));
  if (o.mode === 'words' && o.items.length < neededItems(o.size, o.freeCenter)) return [];
  const seen = new Set<string>();
  const cards: Card[] = [];
  for (let i = 0; i < o.count; i++) {
    let card: Card;
    let id: string;
    let tries = 0;
    do {
      card = o.mode === 'bingo75' ? bingo75Card(rnd, o.freeCenter) : wordCard(o.items, o.size, o.freeCenter, rnd);
      id = card.cells.join('\n');
    } while (seen.has(id) && ++tries < 50);
    seen.add(id);
    cards.push(card);
  }
  return cards;
}
