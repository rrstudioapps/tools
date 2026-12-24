// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { knockout, parseNames, parseScore, roundRobin, seedOrder, shuffle, standings, toCsv } from './tournament-bracket';

describe('tornei', () => {
  it('controlla l\'elenco dei partecipanti', () => {
    expect(parseNames('  Anna \n\n Bruno   Rossi \n', 'robin')).toEqual({ names: ['Anna', 'Bruno Rossi'], error: null });
    expect(parseNames('Anna', 'robin').error).toBe('few');
    expect(parseNames('Anna\nanna', 'robin').error).toBe('dup');
    expect(parseNames('A\n' + 'b'.repeat(61), 'robin').error).toBe('long');
    const many = Array.from({ length: 33 }, (_, i) => `p${i}`).join('\n');
    expect(parseNames(many, 'robin').error).toBe('many');
    expect(parseNames(many, 'knockout').error).toBeNull();
  });

  it('girone: ogni coppia una volta, un impegno per giornata, casa e trasferta in equilibrio', () => {
    for (let n = 2; n <= 32; n++) {
      const rounds = roundRobin(n, 1);
      expect(rounds.length).toBe(n % 2 ? n : n - 1);
      const pairs = new Set<string>();
      const balance = new Array<number>(n).fill(0);
      for (const r of rounds) {
        const busy = r.matches.flatMap((m) => [m.home, m.away]);
        if (r.rest !== null) busy.push(r.rest);
        expect(new Set(busy).size).toBe(n);
        expect(busy.length).toBe(n);
        for (const m of r.matches) {
          pairs.add([m.home, m.away].sort((a, b) => a - b).join('-'));
          balance[m.home]++;
          balance[m.away]--;
        }
      }
      expect(pairs.size).toBe((n * (n - 1)) / 2);
      expect(Math.max(...balance.map(Math.abs))).toBeLessThanOrEqual(1);
    }
  });

  it('ritorno: campi invertiti e identificativi distinti', () => {
    const rounds = roundRobin(4, 2);
    const all = rounds.flatMap((r) => r.matches);
    expect(rounds.length).toBe(6);
    expect(new Set(all.map((m) => m.id)).size).toBe(12);
    expect(new Set(all.map((m) => `${m.home}>${m.away}`)).size).toBe(12);
  });

  it('classifica: punti, differenza, segnati e posizioni a pari merito', () => {
    const rounds = [{ rest: null, matches: [{ id: 'x', home: 0, away: 1 }, { id: 'y', home: 2, away: 3 }] }];
    const rows = standings(4, rounds, { x: ['1', '1'], y: ['3', '0'] }, 3);
    expect(rows.map((r) => [r.player, r.points, r.rank])).toEqual([[2, 3, 1], [0, 1, 2], [1, 1, 2], [3, 0, 4]]);
    expect(standings(4, rounds, { y: ['3', ''] }, 3).every((r) => r.played === 0 && r.rank === 1)).toBe(true);
    expect(standings(4, rounds, { y: ['2', '1'] }, 2)[0].points).toBe(2);
  });

  it('accetta solo punteggi interi da 0 a 999', () => {
    expect(['0', ' 12 ', '999'].map(parseScore)).toEqual([0, 12, 999]);
    expect(['', '-1', '1.5', '1000', 'a'].map(parseScore)).toEqual([null, null, null, null, null]);
  });

  it('teste di serie nell\'ordine usuale del tabellone', () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(seedOrder(16)).toEqual([1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11]);
  });

  it('eliminazione: i posti vuoti vanno alle prime teste di serie', () => {
    const rounds = knockout(5, {});
    expect(rounds.map((r) => r.length)).toEqual([4, 2, 1]);
    expect(rounds[0].filter((t) => t.bye).map((t) => t.winner)).toEqual([0, 1, 2]);
    expect(rounds[1][0]).toMatchObject({ a: 0, b: null, winner: null });
    expect(rounds[1][1]).toMatchObject({ a: 1, b: 2 });
    expect(knockout(2, {}).length).toBe(1);
    expect(knockout(64, {}).length).toBe(6);
  });

  it('eliminazione: avanza il vincitore e le scelte superate non valgono', () => {
    const picks = { 'k0-0': 0, 'k0-1': 1, 'k1-0': 0 };
    expect(knockout(4, picks)[1][0].winner).toBe(0);
    const changed = knockout(4, { ...picks, 'k0-0': 3 });
    expect(changed[1][0]).toMatchObject({ a: 3, b: 1, winner: null });
  });

  it('il sorteggio è una permutazione', () => {
    expect(shuffle([1, 2, 3], () => 0)).toEqual([2, 3, 1]);
    expect([...shuffle([1, 2, 3, 4, 5])].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('CSV con virgolette e senza formule', () => {
    expect(toCsv([['a;b', 'c"d', '=1+1', -3]], ';')).toBe('"a;b";"c""d";\'=1+1;-3\r\n');
  });
});
