// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';
import { type Matrix, addCriterion, addOption, analyze, emptyMatrix, fromShare, parseFile, removeCriterion, removeOption, toCsv, toShare } from './decision-matrix';

const parse = (s: string) => parseDecimal(s, 'it');

const houses = (): Matrix => ({
  options: ['A', 'B'],
  criteria: [
    { name: 'Prezzo', weight: '5', lower: true },
    { name: 'Spazio', weight: '3', lower: false },
  ],
  scores: [['8', '4'], ['9', '5']],
});

const run = (m: Matrix) => {
  const r = analyze(m, parse);
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe('analyze', () => {
  it('pesa i voti e inverte i criteri «meno è meglio»', () => {
    const r = run(houses());
    expect(r.ranking.map((x) => [x.option, x.total, x.rank])).toEqual([[1, 5.625, 1], [0, 4.625, 2]]);
    expect(r.ranking[0].parts).toEqual([3.75, 1.875]);
  });

  it('dice di quanto cambiare ogni peso per cambiare il primo posto', () => {
    expect(run(houses()).sensitivity).toEqual([
      { criterion: 0, change: { from: 5, to: 3, option: 0 } },
      { criterion: 1, change: { from: 3, to: 5, option: 0 } },
    ]);
  });

  it('la soglia è davvero il punto di sorpasso', () => {
    const m: Matrix = { options: ['a', 'b', 'c'], criteria: ['7', '4', '3'].map((weight) => ({ name: '', weight, lower: false })), scores: [['9', '3', '5'], ['2', '8', '6'], ['4', '4', '10']] };
    const r = run(m);
    const winner = r.ranking[0].option;
    for (const s of r.sensitivity!) {
      if (!s.change) continue;
      const step = Math.sign(s.change.to - s.change.from) * 0.001;
      const at = (w: number) => run({ ...m, criteria: m.criteria.map((c, j) => (j === s.criterion ? { ...c, weight: String(w).replace('.', ',') } : c)) }).ranking[0].option;
      expect(at(s.change.to - step)).toBe(winner);
      expect(at(s.change.to + step)).not.toBe(winner);
    }
  });

  it('non propone pesi negativi né cambiamenti dove non ce ne sono', () => {
    const m = houses();
    m.scores = [['4', '4'], ['9', '5']]; // A vince e basta: nessun peso ribalta, al massimo pareggia
    expect(run(m).sensitivity).toEqual([{ criterion: 0, change: null }, { criterion: 1, change: null }]);
  });

  it('riconosce il pari merito', () => {
    const m = houses();
    m.scores = [['5', '5'], ['7', '7']];
    const r = run(m);
    expect(r.ranking.map((x) => x.rank)).toEqual([1, 1]);
    expect(r.sensitivity).toBeNull();
  });

  it('segnala voti mancanti, fuori scala e pesi nulli', () => {
    const m = houses();
    m.scores[0][0] = '';
    expect(analyze(m, parse)).toEqual({ ok: false, error: 'missing', missing: 1 });
    m.scores[0][0] = '11';
    expect(analyze(m, parse)).toEqual({ ok: false, error: 'score', criterion: 0, option: 0 });
    m.criteria[0].weight = '-1';
    expect(analyze(m, parse)).toEqual({ ok: false, error: 'weight', criterion: 0 });
    const zero = houses();
    zero.criteria.forEach((c) => (c.weight = '0'));
    expect(analyze(zero, parse)).toEqual({ ok: false, error: 'zero' });
  });
});

describe('modifiche e file', () => {
  it('aggiunge e toglie righe e colonne rispettando i limiti', () => {
    const m = addCriterion(addOption(houses()));
    expect(m.scores).toEqual([['8', '4', ''], ['9', '5', ''], ['', '', '']]);
    expect(removeCriterion(removeOption(m, 0), 0).scores).toEqual([['5', ''], ['', '']]);
    expect(removeOption(emptyMatrix(), 0).options).toHaveLength(2);
    let big = emptyMatrix();
    for (let i = 0; i < 30; i++) big = addCriterion(addOption(big));
    expect([big.options.length, big.criteria.length]).toEqual([12, 20]);
  });

  it('va e torna da link e JSON, e rifiuta i dati incoerenti', () => {
    expect(fromShare(toShare(houses()))).toEqual(houses());
    expect(parseFile(JSON.stringify(toShare(houses())))).toEqual(houses());
    expect(fromShare({ ...toShare(houses()), scores: ['1'] })).toBeNull();
    expect(parseFile('{')).toBeNull();
    expect(parseFile('null')).toBeNull();
  });

  it('scrive il CSV senza formule', () => {
    expect(toCsv([['=a', 'b,c']], ',')).toBe('\'=a,"b,c"\r\n');
  });
});
