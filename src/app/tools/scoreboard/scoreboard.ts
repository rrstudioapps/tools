// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Segnapunti: la partita è un elenco di eventi (punti a un giocatore, un turno per tutti, chiusura di un set);
 * punteggi, set e vincitore si ricavano sempre dall'elenco, quindi «annulla» toglie l'ultimo evento.
 */

export const LIMITS = { players: [2, 12], target: [0, 1_000_000], sets: [1, 9], points: 100_000, name: 30, events: 5000 } as const;

export type Winning = 'high' | 'low';

export interface Rules {
  winning: Winning;
  /** Punteggio che chiude il set; 0 = nessun limite. */
  target: number;
  /** Con «high»: servono 2 punti di scarto. */
  twoAhead: boolean;
  /** Set da vincere per vincere la partita (1 = partita secca). */
  sets: number;
}

export type GameEvent =
  | { kind: 'points'; player: number; value: number }
  | { kind: 'round'; values: number[] }
  | { kind: 'set'; winner: number };

export interface State {
  /** Punti del set in corso. */
  scores: number[];
  sets: number[];
}

export function replay(events: readonly GameEvent[], players: number): State {
  let scores = new Array<number>(players).fill(0);
  const sets = new Array<number>(players).fill(0);
  for (const e of events) {
    if (e.kind === 'points') scores[e.player] += e.value;
    else if (e.kind === 'round') scores = scores.map((s, i) => s + (e.values[i] ?? 0));
    else {
      sets[e.winner]++;
      scores = new Array<number>(players).fill(0);
    }
  }
  return { scores, sets };
}

/** L'unico giocatore con il valore migliore, oppure null se c'è parità. */
function single(scores: readonly number[], winning: Winning): number | null {
  const best = winning === 'high' ? Math.max(...scores) : Math.min(...scores);
  const first = scores.indexOf(best);
  return scores.indexOf(best, first + 1) < 0 ? first : null;
}

/**
 * Vincitore del set in corso secondo il limite di punti, o null. «high»: il primo in testa che arriva al limite;
 * «low»: quando qualcuno arriva al limite vince chi ha meno punti. In parità si continua.
 */
export function setWinner(scores: readonly number[], rules: Rules): number | null {
  if (rules.target <= 0 || Math.max(...scores) < rules.target) return null;
  const leader = single(scores, rules.winning);
  if (leader === null) return null;
  if (rules.winning === 'high' && rules.twoAhead) {
    const second = Math.max(...scores.filter((_, i) => i !== leader));
    if (scores[leader] - second < 2) return null;
  }
  return leader;
}

/** Chi ha vinto i set necessari, o null. */
export function matchWinner(state: State, rules: Rules): number | null {
  if (rules.sets <= 1) return setWinner(state.scores, rules);
  const i = state.sets.findIndex((s) => s >= rules.sets);
  return i >= 0 ? i : null;
}

/**
 * Chi prenderebbe il set chiudendolo ora: il vincitore per limite, oppure, senza limite, chi è in testa da solo.
 * Null se non si può chiudere (partita a set unico o già vinta, parità, limite non raggiunto).
 */
export function closableSet(events: readonly GameEvent[], state: State, rules: Rules): number | null {
  if (rules.sets <= 1 || matchWinner(state, rules) !== null) return null;
  if (rules.target > 0) return setWinner(state.scores, rules);
  const played = events.length > 0 && events[events.length - 1].kind !== 'set';
  return played ? single(state.scores, rules.winning) : null;
}

export interface Standing {
  player: number;
  score: number;
  sets: number;
  /** Posizione in classifica: a pari merito la stessa. */
  rank: number;
}

/** Classifica: prima i set vinti, poi il punteggio. */
export function standings(state: State, winning: Winning): Standing[] {
  const sign = winning === 'high' ? -1 : 1;
  const compare = (a: Omit<Standing, 'rank'>, b: Omit<Standing, 'rank'>) => b.sets - a.sets || sign * (a.score - b.score);
  const list = state.scores.map((score, player) => ({ player, score, sets: state.sets[player] })).sort(compare);
  const out: Standing[] = [];
  list.forEach((s, i) => out.push({ ...s, rank: i > 0 && compare(list[i - 1], s) === 0 ? out[i - 1].rank : i + 1 }));
  return out;
}

/** Punti scritti a mano: intero, anche negativo; «» vale 0; null se non valido. */
export function parsePoints(text: string): number | null {
  const t = text.trim().replace('−', '-');
  if (t === '') return 0;
  if (!/^[+-]?\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return Math.abs(n) <= LIMITS.points ? n : null;
}

/** Riepilogo da copiare: una riga per giocatore, dalla prima posizione. */
export function resultText(state: State, names: readonly string[], rules: Rules, words: { points: string; sets: string }): string {
  return standings(state, rules.winning)
    .map((s) => `${s.rank}. ${names[s.player]}: ${s.score} ${words.points}${rules.sets > 1 ? `, ${words.sets} ${s.sets}` : ''}`)
    .join('\n');
}
