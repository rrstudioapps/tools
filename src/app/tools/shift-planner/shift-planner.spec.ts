// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  pdfReplaced,
  analyse, cellKey, formatClock, formatHours, isoDay, parseCell, parseDay, parsePeople, parseShifts, periodDays, rotate, type Grid, type ShiftInput,
} from './shift-planner';

const shift = (code: string, start: string, end: string, pause = ''): ShiftInput => ({ code, name: code, start, end, pause });
const { shifts } = parseShifts([shift('M', '06:00', '14:00', '30'), shift('P', '14:00', '22:00'), shift('N', '22:00', '06:00')]);
const days = periodDays('2026-03-04', 'week');
const grid = (cells: [number, string][]): Grid => Object.fromEntries(cells.map(([i, v]) => [cellKey('Anna', days[0] + i), v]));
const check = (cells: [number, string][], minRest: number | null = null) => analyse(grid(cells), ['Anna'], days, shifts, minRest);

describe('turni: periodo', () => {
  it('settimana da lunedì e mese intero', () => {
    expect(days.map(isoDay)).toEqual(['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08']);
    expect(periodDays('2026-03-08', 'week')).toEqual(days);
    expect(periodDays('2028-02-10', 'month')).toHaveLength(29);
    expect(periodDays('', 'week')).toEqual([]);
    expect(parseDay('2026-02-30')).toBeNull();
  });
});

describe('turni: definizioni', () => {
  it('oltre mezzanotte e pausa', () => {
    expect(shifts.get('N')).toMatchObject({ start: 1320, end: 1800, net: 480 });
    expect(shifts.get('M')!.net).toBe(450);
    expect(formatHours(450)).toBe('7:30');
    expect(formatClock(1800)).toBe('06:00');
  });
  it('errori', () => {
    const bad = parseShifts([shift('', '06:00', '07:00'), shift('A B', '06:00', '07:00'), shift('x', '06:00', '06:00'), shift('y', '25:00', '07:00'), shift('z', '06:00', '07:00', '60'), shift('k', '06:00', '07:00'), shift('K', '06:00', '07:00')]);
    expect(bad.errors.map((e) => e.code)).toEqual(['code', 'code', 'time', 'time', 'pause', 'duplicate']);
  });
  it('persone senza doppioni e con limite', () => {
    expect(parsePeople(' Anna \n\nanna\nMarco  Rossi')).toEqual({ people: ['Anna', 'Marco Rossi'], duplicates: ['anna'], tooMany: false });
    expect(parsePeople(Array.from({ length: 51 }, (_, i) => `p${i}`).join('\n'))).toMatchObject({ tooMany: true });
  });
  it('celle con più sigle, riposo e sigle sconosciute', () => {
    const cell = parseCell('m+P - r Z', shifts);
    expect(cell.found.map((s) => s.code)).toEqual(['M', 'P']);
    expect(cell.unknown).toEqual(['Z']);
  });
});

describe('turni: ore e avvisi', () => {
  it('somma le ore nette del periodo', () => {
    const s = check([[0, 'M'], [1, 'N'], [6, 'N'], [7, 'M']]);
    expect(s.totals).toEqual([{ person: 'Anna', minutes: 450 + 480 + 480, count: 3 }]);
  });
  it('sovrapposizione fra notte e mattina seguente', () => {
    // la notte finisce alle 6, quando inizia la mattina: riposo zero, non sovrapposizione
    expect(check([[0, 'N'], [1, 'M']]).warnings).toEqual([]);
    expect(check([[0, 'M M']]).warnings).toMatchObject([{ type: 'overlap' }]);
    expect(check([[0, 'N'], [1, 'M']], 660).warnings).toMatchObject([{ type: 'rest', rest: 0, previous: days[0], day: days[1] }]);
  });
  it('riposo scelto dall\'utente, anche al confine del periodo', () => {
    expect(check([[0, 'P'], [1, 'M']], 8 * 60).warnings).toEqual([]);
    expect(check([[0, 'P'], [1, 'M']], 9 * 60).warnings).toMatchObject([{ type: 'rest', rest: 480 }]);
    expect(check([[-1, 'N'], [0, 'M']], 60).warnings).toHaveLength(1);
    expect(check([[-3, 'M'], [-2, 'M']], 48 * 60).warnings).toEqual([]);
  });
  it('sigla sconosciuta', () => {
    expect(check([[2, 'Q']]).warnings).toMatchObject([{ type: 'unknown', text: 'Q' }]);
  });
});

describe('turni: rotazione', () => {
  const pattern = ['M', 'P', '-'];
  const read = (g: Grid, person: string, list = days) => list.slice(0, 4).map((d) => g[cellKey(person, d)]);
  it('sfasa le persone e ripete lo schema', () => {
    const g = rotate({}, ['Anna', 'Marco'], days, pattern, 1, days[0]);
    expect(read(g, 'Anna')).toEqual(['M', 'P', '', 'M']);
    expect(read(g, 'Marco')).toEqual(['P', '', 'M', 'P']);
  });
  it('con la stessa partenza la settimana dopo prosegue', () => {
    const next = days.map((d) => d + 7);
    expect(read(rotate({}, ['Anna'], next, pattern, 0, days[0]), 'Anna', next)).toEqual(['P', '', 'M', 'P']);
    expect(read(rotate({}, ['Anna'], days, pattern, 0, days[0] + 1), 'Anna')).toEqual(['', 'M', 'P', '']);
  });
  it('schema vuoto: griglia invariata', () => {
    expect(rotate({ a: 'x' }, ['Anna'], days, [], 1, 0)).toEqual({ a: 'x' });
  });
});

describe('PDF: caratteri sostituiti', () => {
  it('elenca una volta quelli fuori da WinAnsi, non quelli ammessi', () => {
    expect(pdfReplaced(['Città € – “ok” … Œ', 'Łódź ☃', 'Ł 😀\t\n'])).toEqual(['Ł', 'ź', '☃', '😀']);
    expect(pdfReplaced(['e\u0301 perche\u0300'])).toEqual([]);
  });
});
