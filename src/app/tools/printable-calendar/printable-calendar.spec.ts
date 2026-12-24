// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument } from 'pdf-lib';
import { toDayNo } from '../calcolo-giorni-lavorativi/workdays';
import { buildCalendarPdf, type CalendarPdfModel } from './printable-calendar-pdf';
import { MAX_EVENTS, buildCalendar, buildMonth, columnOrder, entries, isoWeek, parseEvents, type CalendarOptions } from './printable-calendar';

const base: CalendarOptions = { scope: 'month', year: 2026, month: 4, weekStart: 'mon', weekNumbers: true, holidays: true };
const days = (m: ReturnType<typeof buildMonth>) => m.weeks.flatMap((w) => w.days).filter((d) => d !== null);

describe('settimana ISO 8601', () => {
  it('casi di confine noti', () => {
    const cases: [number, number, number, number][] = [
      [2005, 1, 1, 53],
      [2007, 1, 1, 1],
      [2008, 12, 28, 52],
      [2008, 12, 29, 1],
      [2010, 1, 3, 53],
      [2026, 12, 31, 53],
    ];
    for (const [y, m, d, w] of cases) expect(isoWeek(toDayNo(y, m, d)), `${y}-${m}-${d}`).toBe(w);
  });
});

describe('mese', () => {
  it('aprile 2026: cinque righe, mercoledì il primo, settimane 14-18', () => {
    const m = buildMonth(2026, 4, base, [], 'it');
    expect(m.weeks.map((w) => w.number)).toEqual([14, 15, 16, 17, 18]);
    expect(m.weeks[0].days.map((d) => d?.d ?? 0)).toEqual([0, 0, 1, 2, 3, 4, 5]);
    expect(days(m).length).toBe(30);
  });

  it('inizio domenica: cambia la griglia, il numero è quello del lunedì della riga', () => {
    const m = buildMonth(2026, 4, { ...base, weekStart: 'sun' }, [], 'it');
    expect(m.weeks[0].days.map((d) => d?.d ?? 0)).toEqual([0, 0, 0, 1, 2, 3, 4]);
    expect(m.weeks[1].days[0]?.d).toBe(5);
    expect(m.weeks[1].number).toBe(15);
    expect(columnOrder('sun')).toEqual([6, 0, 1, 2, 3, 4, 5]);
  });

  it('febbraio bisestile, di quattro righe, e anni lontani', () => {
    expect(days(buildMonth(2028, 2, base, [], 'it')).length).toBe(29);
    expect(days(buildMonth(2100, 2, base, [], 'it')).length).toBe(28);
    expect(buildMonth(2027, 2, base, [], 'it').weeks.length).toBe(4);
    expect(days(buildMonth(9999, 12, base, [], 'it')).length).toBe(31);
  });

  it('festività: Pasqua mobile, in inglese, facoltative', () => {
    const names = (o: CalendarOptions, lang: 'it' | 'en') => entries([buildMonth(o.year, o.month, o, [], lang)]).map((e) => [e.day, e.text]);
    expect(names(base, 'it')).toEqual([[5, 'Pasqua'], [6, "Lunedì dell'Angelo"], [25, 'Festa della Liberazione']]);
    expect(names({ ...base, year: 2024, month: 3 }, 'en')).toEqual([[31, 'Easter Sunday']]);
    expect(names({ ...base, holidays: false }, 'it')).toEqual([]);
  });
});

describe('eventi', () => {
  it('tre scritture e ricorrenze annuali', () => {
    const r = parseEvents('2026-04-10 Dentista\n\n25/4 Gita\r\n1.4.2027 Trasloco');
    expect(r.errors).toEqual([]);
    expect(r.events).toEqual([
      { year: 2026, month: 4, day: 10, text: 'Dentista' },
      { year: null, month: 4, day: 25, text: 'Gita' },
      { year: 2027, month: 4, day: 1, text: 'Trasloco' },
    ]);
    const m = buildMonth(2026, 4, base, r.events, 'it');
    expect(days(m).filter((d) => d.events.length).map((d) => d.d)).toEqual([10, 25]);
  });

  it('errori con il numero di riga', () => {
    const r = parseEvents(`ciao\n31/4 x\n29/2/2027 y\n29/2 ok\n13/13 z\n1/1 ${'a'.repeat(101)}`);
    expect(r.errors).toEqual([
      { line: 1, code: 'format' },
      { line: 2, code: 'date' },
      { line: 3, code: 'date' },
      { line: 5, code: 'date' },
      { line: 6, code: 'long' },
    ]);
    expect(r.events.length).toBe(1);
  });

  it('il 29/02 annuale compare solo negli anni bisestili', () => {
    const { events } = parseEvents('29/02 compleanno');
    const count = (year: number) => entries(buildCalendar({ ...base, scope: 'year', year, holidays: false }, events, 'it')).length;
    expect([count(2027), count(2028)]).toEqual([0, 1]);
  });

  it('oltre il limite si ferma con un errore', () => {
    const r = parseEvents(Array(MAX_EVENTS + 1).fill('1/1 a').join('\n'));
    expect(r.events.length).toBe(MAX_EVENTS);
    expect(r.errors).toEqual([{ line: MAX_EVENTS + 1, code: 'many' }]);
  });
});

describe('calendario e PDF', () => {
  const labels = {
    title: 'Calendario',
    months: Array.from({ length: 12 }, (_, i) => `M${i + 1}`),
    weekdays: ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'],
    initials: ['L', 'M', 'M', 'G', 'V', 'S', 'D'],
    week: 'Sett.',
    list: 'Elenco',
  };
  const model = (o: Partial<CalendarOptions>, extra: Partial<CalendarPdfModel> = {}, text = ''): CalendarPdfModel => {
    const options = { ...base, ...o };
    return { months: buildCalendar(options, parseEvents(text).events, 'it'), scope: options.scope, weekStart: options.weekStart, weekNumbers: true, format: 'a4', orientation: 'landscape', labels, ...extra };
  };
  const load = async (m: CalendarPdfModel) => PDFDocument.load(await buildCalendarPdf(m));

  it('un mese o dodici, anno non valido senza mesi', () => {
    expect(buildCalendar(base, [], 'it').length).toBe(1);
    expect(buildCalendar({ ...base, scope: 'months' }, [], 'it').length).toBe(12);
    expect(buildCalendar({ ...base, year: 1500 }, [], 'it')).toEqual([]);
    expect(buildCalendar({ ...base, year: Number.NaN }, [], 'it')).toEqual([]);
  });

  it('pagine e misure: A4 orizzontale, A3 verticale', async () => {
    const a4 = await load(model({}));
    expect(a4.getPageCount()).toBe(1);
    expect(a4.getPage(0).getWidth()).toBeCloseTo((297 * 72) / 25.4, 3);
    const a3 = await load(model({ scope: 'months' }, { format: 'a3', orientation: 'portrait' }));
    expect(a3.getPageCount()).toBe(12);
    expect(a3.getPage(0).getHeight()).toBeCloseTo((420 * 72) / 25.4, 3);
  });

  it('anno: griglia più elenco delle festività; senza voci una pagina sola', async () => {
    expect((await load(model({ scope: 'year' }))).getPageCount()).toBe(2);
    expect((await load(model({ scope: 'year', holidays: false }))).getPageCount()).toBe(1);
  });

  it('casella troppo piena: si aggiunge l’elenco; caratteri fuori da WinAnsi non fanno fallire', async () => {
    const many = Array.from({ length: 40 }, (_, i) => `10/4 evento ${i} 🎉 Łódź`).join('\n');
    expect((await load(model({}, {}, many))).getPageCount()).toBe(2);
  });
});
