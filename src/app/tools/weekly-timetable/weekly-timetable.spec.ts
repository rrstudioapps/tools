// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  pdfReplaced, PALETTE, buildIcs, buildScene, fit, nextSlot, slotErrors, subjectAt, toSvg, type Slot, type Timetable } from './weekly-timetable';

const slot = (id: number, start: string, end: string, isBreak = false, label = ''): Slot => ({ id, start, end, isBreak, label });
const names = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const table: Timetable = {
  title: '3ª <B>',
  days: [0, 2],
  slots: [slot(1, '08:00', '09:00'), slot(2, '09:00', '09:15', true, 'Pausa')],
  subjects: [{ id: 7, name: 'Matematica, 1', teacher: 'Rossi; A.', room: 'A1', color: 2 }],
  cells: { '1-2': 7, '1-4': 7, '2-0': 7 },
};
// 2026-03-03 è un martedì
const ics = (from = '2026-03-03', weeks = 10) => buildIcs(table, from, weeks, Date.UTC(2026, 0, 1, 12));

describe('orario: fasce', () => {
  it('errori di orario, ordine e sovrapposizione', () => {
    const list = [slot(1, '', '09:00'), slot(2, '09:00', '09:00'), slot(3, '10:00', '11:00'), slot(4, '10:30', '12:00'), slot(5, '12:00', '13:00')];
    expect(slotErrors(list).map((e) => [e.row, e.code])).toEqual([[1, 'time'], [2, 'order'], [4, 'overlap']]);
  });
  it('la fascia aggiunta segue l\'ultima', () => {
    expect(nextSlot([slot(1, '08:00', '09:00')], 2)).toMatchObject({ start: '09:00', end: '10:00' });
    expect(nextSlot([slot(1, '22:00', '23:30')], 2)).toMatchObject({ start: '23:30', end: '23:59' });
    expect(nextSlot([slot(1, '08:00', '')], 2)).toMatchObject({ start: '', end: '' });
  });
  it('una casella con materia senza nome è vuota', () => {
    expect(subjectAt(table, 1, 2)?.name).toBe('Matematica, 1');
    expect(subjectAt({ ...table, subjects: [{ ...table.subjects[0], name: ' ' }] }, 1, 2)).toBeUndefined();
  });
});

describe('orario: disegno', () => {
  it('colora le caselle, unisce la pausa e fa l\'escape', () => {
    const scene = buildScene(table, names);
    expect(scene.width).toBe(12 * 2 + 84 + 2 * 148);
    expect(scene.boxes.filter((b) => b.fill === PALETTE[2])).toHaveLength(1);
    expect(scene.boxes.some((b) => b.w === 296)).toBe(true);
    const svg = toSvg(scene);
    expect(svg).toContain('3ª &lt;B&gt;');
    expect(svg).toContain('Mer');
    expect(svg).not.toContain('Ven');
  });
  it('accorcia i testi', () => {
    expect(fit('abcdef', 4, (s) => [...s].length)).toBe('abc…');
    expect(fit('abc', 4, (s) => s.length)).toBe('abc');
  });
});

describe('orario: ICS', () => {
  it('solo caselle dei giorni mostrati, prima ricorrenza dalla data scelta', () => {
    const text = ics()!;
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(text).toContain('DTSTART:20260304T080000\r\nDTEND:20260304T090000\r\nRRULE:FREQ=WEEKLY;COUNT=10');
    expect(text).toContain('DTSTAMP:20260101T120000Z');
    expect(text).toContain('SUMMARY:Matematica\\, 1');
    expect(text).toContain('DESCRIPTION:Rossi\\; A.');
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
  it('il giorno già passato nella settimana va alla successiva', () => {
    expect(ics('2026-03-05')).toContain('DTSTART:20260311T080000');
  });
  it('dati insufficienti', () => {
    expect(ics('')).toBeNull();
    expect(ics('2026-02-30')).toBeNull();
    expect(ics('2026-03-03', 0)).toBeNull();
    expect(ics('2026-03-03', 61)).toBeNull();
    expect(buildIcs({ ...table, cells: {} }, '2026-03-03', 1, 0)).toBeNull();
  });
});

describe('PDF: caratteri sostituiti', () => {
  it('elenca una volta quelli fuori da WinAnsi, non quelli ammessi', () => {
    expect(pdfReplaced(['Città € – “ok” … Œ', 'Łódź ☃', 'Ł 😀\t\n'])).toEqual(['Ł', 'ź', '☃', '😀']);
    expect(pdfReplaced(['e\u0301 perche\u0300'])).toEqual([]);
  });
});
