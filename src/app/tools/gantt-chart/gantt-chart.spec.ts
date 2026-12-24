// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument } from 'pdf-lib';
import { buildGanttPdf } from './gantt-chart-pdf';
import {
  pdfReplaced,
  pdfLayout,
  buildScene, chartRows, clip, emptyTask, fromCsv, isoDay, parseDay, parseHolidays, pngScale, removeTask, schedule, toCsvRows, toSvg,
  type CalendarRules, type TaskInput,
} from './gantt-chart';

const all: CalendarRules = { workdays: false, holidays: new Set() };
const work: CalendarRules = { workdays: true, holidays: new Set() };
const task = (over: Partial<TaskInput>): TaskInput => ({ ...emptyTask(), name: 'A', ...over });
const span = (inputs: TaskInput[], rules = all) => schedule(inputs, rules).tasks.map((t) => [isoDay(t.start), isoDay(t.end), t.duration]);
const codes = (inputs: TaskInput[], rules = all) => schedule(inputs, rules).errors.map((e) => e.code);

describe('gantt: date', () => {
  it('legge ISO e giorno/mese/anno, rifiuta date inesistenti', () => {
    expect(parseDay('1970-01-02')).toBe(1);
    expect(parseDay('2/3/2026')).toBe(parseDay('2026-03-02'));
    expect(parseDay('2026-02-29')).toBeNull();
    expect(parseDay('2028-02-29')).not.toBeNull();
    expect(parseDay('domani')).toBeNull();
  });
  it('separa le festività non riconosciute', () => {
    const h = parseHolidays('2026-12-25; 1/1/2027, boh');
    expect(h.days.size).toBe(2);
    expect(h.invalid).toEqual(['boh']);
  });
});

describe('gantt: pianificazione', () => {
  it('durata in giorni di calendario, estremi compresi', () => {
    expect(span([task({ start: '2026-03-02', duration: '3' })])).toEqual([['2026-03-02', '2026-03-04', 3]]);
    expect(span([task({ start: '2026-03-02', end: '2026-03-04' })])).toEqual([['2026-03-02', '2026-03-04', 3]]);
  });
  it('salta fine settimana e festività nei giorni lavorativi', () => {
    // venerdì 6 marzo 2026 + 2 giorni lavorativi = lunedì 9
    expect(span([task({ start: '2026-03-06', duration: '2' })], work)).toEqual([['2026-03-06', '2026-03-09', 2]]);
    const holidays = { workdays: true, holidays: new Set([parseDay('2026-03-09')!]) };
    expect(span([task({ start: '2026-03-07', duration: '1' })], holidays)).toEqual([['2026-03-10', '2026-03-10', 1]]);
    expect(codes([task({ start: '2026-03-07', end: '2026-03-08' })], work)).toEqual(['endBefore']);
  });
  it('fine-inizio: il giorno dopo, o lo stesso dopo un traguardo', () => {
    const inputs = [task({ start: '2026-03-02', duration: '2' }), task({ deps: '1', milestone: true }), task({ deps: '2', duration: '1' })];
    expect(span(inputs)).toEqual([
      ['2026-03-02', '2026-03-03', 2],
      ['2026-03-04', '2026-03-04', 0],
      ['2026-03-04', '2026-03-04', 1],
    ]);
  });
  it('spinge avanti un inizio troppo precoce ma lascia quello successivo', () => {
    const first = task({ start: '2026-03-02', duration: '5' });
    const { tasks } = schedule([first, task({ start: '2026-03-03', duration: '1', deps: '1' }), task({ start: '2026-04-01', duration: '1', deps: '1' })], all);
    expect(tasks.map((t) => [isoDay(t.start), t.pushed])).toEqual([
      ['2026-03-02', false],
      ['2026-03-07', true],
      ['2026-04-01', false],
    ]);
  });
  it('dipendenze in avanti risolte', () => {
    expect(span([task({ deps: '2', duration: '1' }), task({ start: '2026-03-02', duration: '1' })])[0][0]).toBe('2026-03-03');
  });
  it('segnala i cicli e chi ne dipende', () => {
    const plan = schedule([task({ deps: '2', duration: '1' }), task({ deps: '1', duration: '1' }), task({ deps: '1', duration: '1' })], all);
    expect(plan.cycle).toEqual([1, 2, 1]);
    expect(plan.errors.map((e) => e.code)).toEqual(['cycle', 'cycle', 'depError']);
  });
  it('errori sui campi', () => {
    const start = '2026-03-02';
    expect(codes([task({ name: '', start, duration: '1' })])).toEqual(['name']);
    expect(codes([task({ duration: '1' })])).toEqual(['noStart']);
    expect(codes([task({ start })])).toEqual(['noEnd']);
    expect(codes([task({ start, duration: '0' })])).toEqual(['duration']);
    expect(codes([task({ start, duration: '1,5' })])).toEqual(['duration']);
    expect(codes([task({ start, end: '2026-03-01' })])).toEqual(['endBefore']);
    expect(codes([task({ start, duration: '1', progress: '101' })])).toEqual(['progress']);
    expect(codes([task({ start, duration: '1', deps: '1' })])).toEqual(['depBad']);
    expect(codes([task({ start, duration: '1', deps: '9' })])).toEqual(['depBad']);
  });
  it('ignora le righe vuote', () => {
    expect(schedule([emptyTask()], all)).toEqual({ tasks: [], errors: [], cycle: [], tooWide: false });
  });
  it('troppi anni fra le attività', () => {
    expect(schedule([task({ start: '2000-01-01', duration: '1' }), task({ start: '2030-01-01', duration: '1' })], all).tooWide).toBe(true);
  });
  it('rinumera le dipendenze quando si toglie una riga', () => {
    const rows = [task({}), task({ deps: '1' }), task({ deps: '1, 2' })];
    expect(removeTask(rows, 1).map((r) => r.deps)).toEqual(['', '1']);
  });
});

describe('gantt: scena', () => {
  const { tasks } = schedule([task({ group: 'G', name: '<b>&', start: '2026-03-02', duration: '3', progress: '50' }), task({ group: 'G', deps: '1', duration: '2' })], all);
  const options = { view: 'days' as const, rules: all, months: Array.from({ length: 12 }, (_, i) => `M${i + 1}`), heading: 'H' };

  it('gruppo con riga di riepilogo', () => {
    expect(chartRows(tasks).map((r) => r.kind)).toEqual(['group', 'task', 'task']);
  });
  it('barre proporzionali e testo con escape', () => {
    const scene = buildScene(tasks, options);
    const bars = scene.shapes.filter((s) => s.kind === 'rect' && (s.role === 'bar' || s.role === 'done'));
    expect(bars.map((b) => (b.kind === 'rect' ? b.w : 0))).toEqual([72, 36, 48]);
    const svg = toSvg(scene);
    expect(svg).toContain('&lt;b&gt;&amp;');
    expect(svg).not.toContain('<b>');
  });
  it('le viste più larghe sono più strette', () => {
    const widths = (['days', 'weeks', 'months'] as const).map((view) => buildScene(tasks, { ...options, view }).width);
    expect(widths[0]).toBeGreaterThan(220);
    expect(widths.every((w) => Number.isFinite(w))).toBe(true);
  });
  it('accorcia i testi lunghi e limita il PNG', () => {
    expect(clip('abcdefghij', 30, 10)).toBe('abcd…');
    expect(pngScale(1000, 500)).toBe(2);
    expect(pngScale(32000, 500)).toBe(0.5);
  });
});

describe('gantt: CSV', () => {
  it('andata e ritorno', () => {
    const inputs = [task({ name: 'A', start: '2026-03-02', duration: '3' }), task({ name: '=1+1', deps: '1', end: '2026-03-09' })];
    const rows = toCsvRows(inputs, schedule(inputs, all).tasks, ['n', 'nome', 'gruppo', 'inizio', 'durata', 'fine', 'avanzamento', 'dipende', 'traguardo']);
    expect(rows[2].slice(4, 6)).toEqual(['5', '2026-03-09']);
    const back = fromCsv(rows)!;
    expect(span(back.tasks)).toEqual(span(inputs));
  });
  it('accetta intestazioni inglesi, date gg/mm e toglie l\'apostrofo antiformula', () => {
    const back = fromCsv([['Name', 'Start', 'Milestone'], ["'=x", '2/3/2026', 'yes']])!;
    expect(back.tasks[0]).toMatchObject({ name: '=x', start: '2026-03-02', milestone: true });
  });
  it('senza colonna del nome è un errore', () => {
    expect(fromCsv([['foo'], ['1']])).toBeNull();
    expect(fromCsv([])).toBeNull();
  });
});

describe('PDF: caratteri sostituiti', () => {
  it('elenca una volta quelli fuori da WinAnsi, non quelli ammessi', () => {
    expect(pdfReplaced(['Città € – “ok” … Œ', 'Łódź ☃', 'Ł 😀\t\n'])).toEqual(['Ł', 'ź', '☃', '😀']);
    expect(pdfReplaced(['e\u0301 perche\u0300'])).toEqual([]);
  });
});

describe('PDF: asse del tempo su più pagine', () => {
  const months = Array.from({ length: 12 }, () => 'm');
  const plan = (count: number, duration: string) => schedule(Array.from({ length: count }, () => task({ start: '2026-03-02', duration })), all).tasks;

  it('un progetto breve sta in una pagina', () => {
    expect(pdfLayout(plan(1, '10'), 'days').pages).toHaveLength(1);
  });
  it('90 giorni in vista giorni: tre pagine a scala leggibile, contigue', () => {
    const layout = pdfLayout(plan(1, '90'), 'days');
    expect(layout.scale).toBe(0.7);
    expect(layout.pages).toHaveLength(3);
    expect(layout.pages[1].window.from).toBe(layout.pages[0].window.to + 1);
  });
  it('righe e tempo si moltiplicano, e il file ha quelle pagine', async () => {
    const tasks = plan(40, '90');
    expect(pdfLayout(tasks, 'days').pages).toHaveLength(6);
    const bytes = await buildGanttPdf(tasks, { view: 'days', rules: all, months, heading: 'h' }, 't');
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(6);
  });
  it('nomi ripetuti e barre tagliate dentro l\'area del tempo', () => {
    const tasks = plan(1, '90');
    for (const page of pdfLayout(tasks, 'days').pages) {
      const scene = buildScene(tasks, { view: 'days', rules: all, months, heading: 'h', ...page });
      expect(scene.shapes.some((s) => s.kind === 'text' && s.text === '1. A')).toBe(true);
      for (const s of scene.shapes) {
        if (s.kind !== 'rect' || s.role !== 'bar') continue;
        expect(s.x).toBeGreaterThanOrEqual(220);
        expect(s.x + s.w).toBeLessThanOrEqual(scene.width);
      }
    }
  });
});
