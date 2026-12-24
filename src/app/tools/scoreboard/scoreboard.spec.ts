// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { closableSet, matchWinner, parsePoints, replay, resultText, setWinner, standings, type GameEvent, type Rules } from './scoreboard';

const rules: Rules = { winning: 'high', target: 0, twoAhead: false, sets: 1 };
const round = (...values: number[]): GameEvent => ({ kind: 'round', values });
const tap = (player: number, value: number): GameEvent => ({ kind: 'points', player, value });

describe('punteggi', () => {
  it('somma turni e punti singoli, e annullare è togliere l’ultimo evento', () => {
    const log = [round(10, 5, 0), tap(1, 7), tap(0, -3)];
    expect(replay(log, 3).scores).toEqual([7, 12, 0]);
    expect(replay(log.slice(0, -1), 3).scores).toEqual([10, 12, 0]);
    expect(replay([], 2)).toEqual({ scores: [0, 0], sets: [0, 0] });
  });

  it('chiudere un set azzera i punti e assegna il set', () => {
    const log: GameEvent[] = [round(3, 1), { kind: 'set', winner: 0 }, tap(1, 2)];
    expect(replay(log, 2)).toEqual({ scores: [0, 2], sets: [1, 0] });
  });
});

describe('vincitore', () => {
  it('vince chi arriva al limite, anche oltre; in parità si continua', () => {
    const r = { ...rules, target: 21 };
    expect(setWinner([20, 3], r)).toBeNull();
    expect(setWinner([21, 3], r)).toBe(0);
    expect(setWinner([22, 25, 1], r)).toBe(1);
    expect(setWinner([23, 23], r)).toBeNull();
    expect(setWinner([50, 1], rules)).toBeNull();
  });

  it('con due punti di scarto si va ai vantaggi', () => {
    const r = { ...rules, target: 25, twoAhead: true };
    expect(setWinner([25, 24], r)).toBeNull();
    expect(setWinner([25, 23], r)).toBe(0);
    expect(setWinner([30, 32], r)).toBe(1);
  });

  it('con «vince il più basso» il limite chiude la partita e vince chi ha meno', () => {
    const r: Rules = { ...rules, winning: 'low', target: 100 };
    expect(setWinner([40, 99, 12], r)).toBeNull();
    expect(setWinner([40, 104, 12], r)).toBe(2);
    expect(setWinner([12, 104, 12], r)).toBeNull();
  });

  it('a set: serve arrivare ai set richiesti', () => {
    const r = { ...rules, target: 5, sets: 2 };
    const log: GameEvent[] = [tap(0, 5)];
    expect(closableSet(log, replay(log, 2), r)).toBe(0);
    expect(matchWinner(replay(log, 2), r)).toBeNull();
    log.push({ kind: 'set', winner: 0 }, tap(0, 5), { kind: 'set', winner: 0 });
    expect(matchWinner(replay(log, 2), r)).toBe(0);
    expect(closableSet(log, replay(log, 2), r)).toBeNull();
  });

  it('senza limite il set si chiude a mano con un solo giocatore in testa', () => {
    const r = { ...rules, sets: 3 };
    const can = (log: GameEvent[]) => closableSet(log, replay(log, 2), r);
    expect(can([])).toBeNull();
    expect(can([round(2, 2)])).toBeNull();
    expect(can([round(2, 3)])).toBe(1);
    expect(can([round(2, 3), { kind: 'set', winner: 1 }])).toBeNull();
    expect(closableSet([round(2, 3)], replay([round(2, 3)], 2), rules)).toBeNull();
  });
});

describe('classifica e testo', () => {
  it('ordina per set e punti, con pari merito', () => {
    const s = standings({ scores: [5, 9, 9, 1], sets: [0, 0, 0, 0] }, 'high');
    expect(s.map((x) => [x.player, x.rank])).toEqual([[1, 1], [2, 1], [0, 3], [3, 4]]);
    expect(standings({ scores: [5, 1], sets: [1, 0] }, 'low')[0].player).toBe(0);
    expect(standings({ scores: [5, 1], sets: [0, 0] }, 'low')[0].player).toBe(1);
  });

  it('scrive il riepilogo', () => {
    const words = { points: 'punti', sets: 'set' };
    expect(resultText({ scores: [3, 8], sets: [0, 0] }, ['Anna', 'Bea'], rules, words)).toBe('1. Bea: 8 punti\n2. Anna: 3 punti');
    expect(resultText({ scores: [0, 0], sets: [2, 1] }, ['Anna', 'Bea'], { ...rules, sets: 2 }, words)).toBe('1. Anna: 0 punti, set 2\n2. Bea: 0 punti, set 1');
  });

  it('valida i punti scritti a mano', () => {
    expect(['', ' 12 ', '-5', '−5', '+3', '100000'].map(parsePoints)).toEqual([0, 12, -5, -5, 3, 100000]);
    for (const bad of ['1.5', '1,5', 'a', '100001', '--1']) expect(parsePoints(bad)).toBeNull();
  });
});
