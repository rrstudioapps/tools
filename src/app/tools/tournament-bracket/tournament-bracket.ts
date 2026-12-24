// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Tornei: girone all'italiana (metodo del cerchio) ed eliminazione diretta con teste di serie.

export const FORMATS = ['robin', 'knockout'] as const;
export type Format = (typeof FORMATS)[number];
export const MAX_PLAYERS: Record<Format, number> = { robin: 32, knockout: 64 };
export const MAX_NAME = 60;

export type NameError = 'few' | 'many' | 'long' | 'dup';

/** Un partecipante per riga; l'ordine delle righe è l'ordine delle teste di serie. */
export function parseNames(text: string, format: Format): { names: string[]; error: NameError | null } {
  const names = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  let error: NameError | null = null;
  if (names.length < 2) error = 'few';
  else if (names.length > MAX_PLAYERS[format]) error = 'many';
  else if (names.some((n) => n.length > MAX_NAME)) error = 'long';
  else if (new Set(names.map((n) => n.toLocaleLowerCase())).size !== names.length) error = 'dup';
  return { names, error };
}

/** Sorteggio (Fisher-Yates) con il generatore casuale sicuro del browser. */
export function shuffle<T>(items: readonly T[], random: (n: number) => number = secureIndex): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Intero uniforme fra 0 e n-1, senza la distorsione del resto. */
function secureIndex(n: number): number {
  const limit = 2 ** 32 - (2 ** 32 % n);
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}

export interface Match {
  id: string;
  home: number;
  away: number;
}
export interface Round {
  matches: Match[];
  /** Chi riposa in questa giornata (partecipanti dispari). */
  rest: number | null;
}

/**
 * Calendario col metodo del cerchio: il primo resta fermo, gli altri ruotano. Casa e trasferta sono
 * assegnate in modo che per ciascuno differiscano al massimo di una; il ritorno le inverte.
 */
export function roundRobin(n: number, legs: 1 | 2): Round[] {
  const size = n + (n % 2);
  const odd = size - 1;
  const atHome = (a: number, b: number): boolean => {
    // l'ultimo di un numero pari: alterna secondo l'avversario
    if (a === odd) return b % 2 !== 0;
    if (b === odd) return a % 2 === 0;
    return ((b - a + odd) % odd) % 2 === 1;
  };
  let circle = Array.from({ length: size }, (_, i) => i);
  const first: Round[] = [];
  for (let r = 0; r < size - 1; r++) {
    const round: Round = { matches: [], rest: null };
    for (let i = 0; i < size / 2; i++) {
      const a = circle[i];
      const b = circle[size - 1 - i];
      if (a >= n || b >= n) {
        round.rest = a >= n ? b : a;
        continue;
      }
      const [home, away] = atHome(a, b) ? [a, b] : [b, a];
      round.matches.push({ id: `g${r}-${round.matches.length}`, home, away });
    }
    first.push(round);
    circle = [circle[0], circle[size - 1], ...circle.slice(1, size - 1)];
  }
  if (legs === 1) return first;
  const second = first.map((round, r) => ({
    rest: round.rest,
    matches: round.matches.map((m, i) => ({ id: `g${first.length + r}-${i}`, home: m.away, away: m.home })),
  }));
  return [...first, ...second];
}

/** Punteggio scritto nel campo: intero fra 0 e 999, altrimenti assente. */
export function parseScore(text: string): number | null {
  return /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null;
}

export type Scores = Readonly<Record<string, readonly [string, string] | undefined>>;

export interface Standing {
  player: number;
  rank: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scored: number;
  conceded: number;
  points: number;
}

/**
 * Classifica: punti (vittoria `winPoints`, pareggio 1), poi differenza, punti segnati, vittorie.
 * Chi è pari in tutto ha la stessa posizione. Contano solo le partite con entrambi i punteggi.
 */
export function standings(n: number, rounds: Round[], scores: Scores, winPoints: number): Standing[] {
  const rows: Standing[] = Array.from({ length: n }, (_, player) => ({
    player, rank: 0, played: 0, won: 0, drawn: 0, lost: 0, scored: 0, conceded: 0, points: 0,
  }));
  for (const m of rounds.flatMap((r) => r.matches)) {
    const h = parseScore(scores[m.id]?.[0] ?? '');
    const a = parseScore(scores[m.id]?.[1] ?? '');
    if (h === null || a === null) continue;
    for (const [row, mine, theirs] of [[rows[m.home], h, a], [rows[m.away], a, h]] as const) {
      row.played++;
      row.scored += mine;
      row.conceded += theirs;
      if (mine > theirs) {
        row.won++;
        row.points += winPoints;
      } else if (mine === theirs) {
        row.drawn++;
        row.points += 1;
      } else row.lost++;
    }
  }
  const compare = (a: Standing, b: Standing) =>
    b.points - a.points || b.scored - b.conceded - (a.scored - a.conceded) || b.scored - a.scored || b.won - a.won;
  rows.sort((a, b) => compare(a, b) || a.player - b.player);
  rows.forEach((row, i) => (row.rank = i && compare(rows[i - 1], row) === 0 ? rows[i - 1].rank : i + 1));
  return rows;
}

/** Ordine delle teste di serie nel tabellone: la 1 e la 2 possono incontrarsi solo in finale. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) order = order.flatMap((s) => [s, order.length * 2 + 1 - s]);
  return order;
}

export interface Tie {
  id: string;
  /** `null`: ancora da decidere (o posto vuoto, se `bye`). */
  a: number | null;
  b: number | null;
  /** Turno saltato: passa `a` senza giocare. */
  bye: boolean;
  winner: number | null;
}

/**
 * Tabellone a eliminazione diretta. `picks` è il vincitore scelto per ogni incontro; una scelta che non è
 * più fra i due (perché è cambiato un turno precedente) viene ignorata. Gli esentati sono le prime teste di serie.
 */
export function knockout(n: number, picks: Readonly<Record<string, number | undefined>>): Tie[][] {
  let size = 2;
  while (size < n) size *= 2;
  let slots: (number | null)[] = seedOrder(size).map((s) => (s <= n ? s - 1 : null));
  const rounds: Tie[][] = [];
  for (let r = 0; slots.length > 1; r++) {
    const ties: Tie[] = [];
    for (let i = 0; i < slots.length; i += 2) {
      const id = `k${r}-${i / 2}`;
      let a = slots[i];
      let b = slots[i + 1];
      const bye = r === 0 && (a === null || b === null);
      if (bye) [a, b] = [a ?? b, null];
      const pick = picks[id];
      const winner = bye ? a : a !== null && b !== null && (pick === a || pick === b) ? pick : null;
      ties.push({ id, a, b, bye, winner });
    }
    rounds.push(ties);
    slots = ties.map((t) => t.winner);
  }
  return rounds;
}

/** CSV con virgolette dove servono; i testi che un foglio di calcolo leggerebbe come formula sono neutralizzati. */
export function toCsv(rows: readonly (readonly (string | number)[])[], separator: ',' | ';'): string {
  const cell = (value: string | number): string => {
    let s = String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return s.includes(separator) || /["\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return rows.map((row) => row.map(cell).join(separator)).join('\r\n') + '\r\n';
}
