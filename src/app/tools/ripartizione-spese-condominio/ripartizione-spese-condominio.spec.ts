// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  EQUAL,
  FULL_TABLE,
  buildStatement,
  byTable,
  formatMoney,
  parseCents,
  parseShare,
  plainAmount,
  removeTable,
  splitCents,
  type Condo,
} from './ripartizione-spese-condominio';
import { decodeCondo, encodeCondo } from './ripartizione-spese-condominio.share';

const CONDO: Condo = {
  tables: ['Proprietà', 'Scale'],
  units: [
    { name: 'A', shares: ['500', '0'] },
    { name: 'B', shares: ['300', '600'] },
    { name: 'C', shares: ['200', '400'] },
  ],
  expenses: [
    { label: 'Pulizie', amount: '100', table: 1 },
    { label: 'Assicurazione', amount: '1.000,01', table: 0 },
    { label: 'Amministratore', amount: '100', table: EQUAL },
  ],
};
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe('ripartizione-spese-condominio', () => {
  it('distribuisce il resto a chi ha il resto più alto, senza perdere centesimi', () => {
    expect(splitCents(100, [1, 1, 1])).toEqual([34, 33, 33]);
    // quote esatte 0,4 - 3,5 - 6,1: il centesimo va al secondo
    expect(splitCents(10, [4, 35, 61])).toEqual([0, 4, 6]);
    expect(splitCents(5, [0, 0])).toEqual([0, 0]);
    const parts = splitCents(10_000_000_000, [333_333, 333_333, 333_334]);
    expect(sum(parts)).toBe(10_000_000_000);
  });

  it('legge millesimi e importi nelle due lingue', () => {
    expect(parseShare('83,333', 'it')).toBe(83333);
    expect(parseShare('83.333', 'en')).toBe(83333);
    expect(parseShare('', 'it')).toBe(0);
    expect(parseShare('1000', 'it')).toBe(FULL_TABLE);
    for (const bad of ['-1', '1000,001', '1,0001', 'x']) expect(parseShare(bad, 'it')).toBeNull();
    expect(parseCents('1.234,5', 'it')).toBe(123450);
    for (const bad of ['', '0', '-5', '1,001', '100000000,01'])
      expect(parseCents(bad, 'it')).toBeNull();
    expect(plainAmount(123405, 'it')).toBe('1234,05');
    expect(plainAmount(5, 'en')).toBe('0.05');
    expect(formatMoney(120001, 'it')).toBe('1.200,01 €');
    expect(formatMoney(123456789, 'en')).toBe('€1,234,567.89');
  });

  it('fa il prospetto per unità e per tabella', () => {
    const s = buildStatement(CONDO, 'it');
    expect(s.problems).toEqual([]);
    expect(s.sums).toEqual([FULL_TABLE, FULL_TABLE]);
    expect(s.total).toBe(120001);
    expect(sum(s.totals)).toBe(120001);
    // A: 0 + 500,01 (resto più alto) + 33,34
    expect(s.totals).toEqual([53335, 39333, 27333]);
    const groups = byTable(s, 3);
    expect(groups.map((g) => g.table)).toEqual([0, 1, EQUAL]);
    expect(groups[1].parts).toEqual([0, 6000, 4000]);
  });

  it('segnala millesimi, importi e tabelle senza valori', () => {
    const bad: Condo = {
      tables: ['P', 'Vuota'],
      units: [
        { name: '', shares: ['abc', ''] },
        { name: '', shares: ['1000', ''] },
      ],
      expenses: [
        { label: 'x', amount: '', table: 0 },
        { label: '', amount: '10', table: 1 },
      ],
    };
    expect(buildStatement(bad, 'it').problems).toEqual([
      { code: 'share', unit: 0, table: 0 },
      { code: 'amount', expense: 0 },
      { code: 'emptyTable', expense: 1, table: 1 },
    ]);
    expect(
      buildStatement({ ...bad, expenses: [{ label: '', amount: '', table: 0 }] }, 'it').problems.at(
        -1,
      ),
    ).toEqual({ code: 'noExpense' });
  });

  it('con millesimi diversi da 1000 ripartisce in proporzione alla somma', () => {
    const s = buildStatement(
      {
        tables: ['P'],
        units: [
          { name: '', shares: ['100'] },
          { name: '', shares: ['300'] },
        ],
        expenses: [{ label: '', amount: '10', table: 0 }],
      },
      'it',
    );
    expect(s.sums).toEqual([400_000]);
    expect(s.totals).toEqual([250, 750]);
  });

  it('togliendo una tabella sposta le spese', () => {
    const next = removeTable(CONDO, 0);
    expect(next.tables).toEqual(['Scale']);
    expect(next.units[1].shares).toEqual(['600']);
    expect(next.expenses.map((e) => e.table)).toEqual([0, 0, EQUAL]);
    expect(removeTable(next, 0)).toBe(next);
  });

  it('passa dal link e torna uguale, scartando le righe senza senso', () => {
    expect(decodeCondo(encodeCondo(CONDO))).toEqual(CONDO);
    expect(decodeCondo({ tables: ['P'], units: ['A\t1\t2\t3'], expenses: ['x\t1\t9'] })).toEqual({
      tables: ['P'],
      units: [{ name: 'A', shares: ['1'] }],
      expenses: [{ label: 'x', amount: '1', table: 0 }],
    });
    expect(decodeCondo({ tables: [], units: [], expenses: [] })).toBeNull();
  });
});
