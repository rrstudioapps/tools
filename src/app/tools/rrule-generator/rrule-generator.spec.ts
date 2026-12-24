// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { RRL_DICTIONARIES } from './rrule-generator.i18n';
import {
  RruleError, buildIcs, coherentUntil, expand, explain, formFromRule, formatRule, isoDate, newRule, numberList, parseBlock, parseDay,
  parseExdates, parseRule, ruleFromForm, ruleLines, type Start, type Words,
} from './rrule-generator';

const start = (date: string, over: Partial<Start> = {}): Start => ({
  day: parseDay(date)!, time: 9 * 3_600_000, allDay: false, zone: 'America/New_York', ...over,
});
const dates = (rule: string, from: string, limit = 100): string[] => expand(parseRule(rule), start(from), { limit }).days.map(isoDate);
const list = (text: string): string[] => text.split(' ');
const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return (e as RruleError).code;
  }
  return '';
};

describe('esempi della RFC 5545 §3.8.5.3', () => {
  const cases: [string, string, string, string][] = [
    ['ogni giorno per 10', 'FREQ=DAILY;COUNT=10', '1997-09-02', '1997-09-02 1997-09-03 1997-09-04 1997-09-05 1997-09-06 1997-09-07 1997-09-08 1997-09-09 1997-09-10 1997-09-11'],
    ['ogni 10 giorni', 'FREQ=DAILY;INTERVAL=10;COUNT=5', '1997-09-02', '1997-09-02 1997-09-12 1997-09-22 1997-10-02 1997-10-12'],
    ['ogni settimana', 'FREQ=WEEKLY;COUNT=10', '1997-09-02', '1997-09-02 1997-09-09 1997-09-16 1997-09-23 1997-09-30 1997-10-07 1997-10-14 1997-10-21 1997-10-28 1997-11-04'],
    ['ogni due settimane mar e gio', 'FREQ=WEEKLY;INTERVAL=2;COUNT=8;WKST=SU;BYDAY=TU,TH', '1997-09-02', '1997-09-02 1997-09-04 1997-09-16 1997-09-18 1997-09-30 1997-10-02 1997-10-14 1997-10-16'],
    ['primo venerdì', 'FREQ=MONTHLY;COUNT=10;BYDAY=1FR', '1997-09-05', '1997-09-05 1997-10-03 1997-11-07 1997-12-05 1998-01-02 1998-02-06 1998-03-06 1998-04-03 1998-05-01 1998-06-05'],
    ['prima e ultima domenica', 'FREQ=MONTHLY;INTERVAL=2;COUNT=10;BYDAY=1SU,-1SU', '1997-09-07', '1997-09-07 1997-09-28 1997-11-02 1997-11-30 1998-01-04 1998-01-25 1998-03-01 1998-03-29 1998-05-03 1998-05-31'],
    ['penultimo lunedì', 'FREQ=MONTHLY;COUNT=6;BYDAY=-2MO', '1997-09-22', '1997-09-22 1997-10-20 1997-11-17 1997-12-22 1998-01-19 1998-02-16'],
    ['primo e ultimo del mese', 'FREQ=MONTHLY;COUNT=10;BYMONTHDAY=1,-1', '1997-09-30', '1997-09-30 1997-10-01 1997-10-31 1997-11-01 1997-11-30 1997-12-01 1997-12-31 1998-01-01 1998-01-31 1998-02-01'],
    ['giugno e luglio', 'FREQ=YEARLY;COUNT=10;BYMONTH=6,7', '1997-06-10', '1997-06-10 1997-07-10 1998-06-10 1998-07-10 1999-06-10 1999-07-10 2000-06-10 2000-07-10 2001-06-10 2001-07-10'],
    ['giorni dell\'anno', 'FREQ=YEARLY;INTERVAL=3;COUNT=10;BYYEARDAY=1,100,200', '1997-01-01', '1997-01-01 1997-04-10 1997-07-19 2000-01-01 2000-04-09 2000-07-18 2003-01-01 2003-04-10 2003-07-19 2006-01-01'],
    ['il terzo fra mar, mer, gio', 'FREQ=MONTHLY;COUNT=3;BYDAY=TU,WE,TH;BYSETPOS=3', '1997-09-04', '1997-09-04 1997-10-07 1997-11-06'],
    ['WKST lunedì', 'FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=MO', '1997-08-05', '1997-08-05 1997-08-10 1997-08-19 1997-08-24'],
    ['WKST domenica', 'FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=SU', '1997-08-05', '1997-08-05 1997-08-17 1997-08-19 1997-08-31'],
    ['30 febbraio saltato', 'FREQ=MONTHLY;BYMONTHDAY=15,30;COUNT=5', '2007-01-15', '2007-01-15 2007-01-30 2007-02-15 2007-03-15 2007-03-30'],
  ];
  it.each(cases)('%s', (_name, rule, from, expected) => expect(dates(rule, from)).toEqual(list(expected)));

  const open: [string, string, string, string][] = [
    ['terzultimo del mese', 'FREQ=MONTHLY;BYMONTHDAY=-3', '1997-09-28', '1997-09-28 1997-10-29 1997-11-28 1997-12-29 1998-01-29 1998-02-26'],
    ['20º lunedì dell\'anno', 'FREQ=YEARLY;BYDAY=20MO', '1997-05-19', '1997-05-19 1998-05-18 1999-05-17'],
    ['lunedì della settimana 20', 'FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO', '1997-05-12', '1997-05-12 1998-05-11 1999-05-17'],
    ['giovedì di marzo', 'FREQ=YEARLY;BYMONTH=3;BYDAY=TH', '1997-03-13', '1997-03-13 1997-03-20 1997-03-27 1998-03-05 1998-03-12'],
    ['sabato dopo la prima domenica', 'FREQ=MONTHLY;BYDAY=SA;BYMONTHDAY=7,8,9,10,11,12,13', '1997-09-13', '1997-09-13 1997-10-11 1997-11-08 1997-12-13 1998-01-10 1998-02-07'],
    ['elezioni USA', 'FREQ=YEARLY;INTERVAL=4;BYMONTH=11;BYDAY=TU;BYMONTHDAY=2,3,4,5,6,7,8', '1996-11-05', '1996-11-05 2000-11-07 2004-11-02'],
    ['penultimo feriale', 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-2', '1997-09-29', '1997-09-29 1997-10-30 1997-11-27 1997-12-30 1998-01-29 1998-02-26 1998-03-30'],
  ];
  it.each(open)('%s', (_name, rule, from, expected) => expect(dates(rule, from, list(expected).length)).toEqual(list(expected)));

  it('ogni giorno fino a UNTIL in UTC', () => {
    const got = dates('FREQ=DAILY;UNTIL=19971224T000000Z', '1997-09-02', 500);
    expect(got.length).toBe(113);
    expect(got[got.length - 1]).toBe('1997-12-23');
  });
  it('ogni giorno di gennaio per tre anni', () => {
    expect(dates('FREQ=YEARLY;UNTIL=20000131T140000Z;BYMONTH=1;BYDAY=SU,MO,TU,WE,TH,FR,SA', '1998-01-01', 500).length).toBe(93);
  });
  it('lun, mer, ven a settimane alterne fino a UNTIL', () => {
    const got = dates('FREQ=WEEKLY;INTERVAL=2;UNTIL=19971224T000000Z;WKST=SU;BYDAY=MO,WE,FR', '1997-09-01');
    expect(got.length).toBe(25);
    expect(got.slice(-2)).toEqual(['1997-12-12', '1997-12-22']);
  });
  it('venerdì 13 con EXDATE su DTSTART', () => {
    const got = expand(parseRule('FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13'), start('1997-09-02'), { limit: 5 });
    expect(got.days.map(isoDate)).toEqual(list('1998-02-13 1998-03-13 1998-11-13 1999-08-13 2000-10-13'));
  });
});

describe('casi limite', () => {
  it('il 31 e il 29 febbraio si saltano, non si spostano', () => {
    expect(dates('FREQ=MONTHLY;COUNT=4', '2027-01-31')).toEqual(list('2027-01-31 2027-03-31 2027-05-31 2027-07-31'));
    expect(dates('FREQ=YEARLY;COUNT=3', '2024-02-29')).toEqual(list('2024-02-29 2028-02-29 2032-02-29'));
  });
  it('EXDATE conta nel COUNT', () => {
    const r = expand(parseRule('FREQ=DAILY;COUNT=3'), start('2027-01-01'), { limit: 10, exdates: new Set([parseDay('2027-01-02')!]) });
    expect(r.days.map(isoDate)).toEqual(['2027-01-01', '2027-01-03']);
    expect(r.more).toBe(false);
  });
  it('una regola impossibile termina', () => {
    expect(dates('FREQ=MONTHLY;BYMONTH=2;BYMONTHDAY=30', '2027-01-01')).toEqual([]);
    expect(dates('FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30;UNTIL=20300101', '2027-01-01')).toEqual([]);
  });
  it('segnala la prima data della regola e le date successive', () => {
    const r = expand(parseRule('FREQ=WEEKLY;BYDAY=FR'), start('2027-01-04'), { limit: 1, from: parseDay('2027-02-01')! });
    expect(isoDate(r.first!)).toBe('2027-01-08');
    expect(r.days.map(isoDate)).toEqual(['2027-02-05']);
    expect(r.more).toBe(true);
  });
  it('errori', () => {
    const bad: [string, string][] = [
      ['', 'empty'], ['COUNT=1', 'noFreq'], ['FREQ=HOURLY', 'unsupported'], ['FREQ=DAILY;BYHOUR=1', 'unsupported'], ['FREQ=SOMETIMES', 'freq'],
      ['FREQ=DAILY;FOO=1', 'unknown'], ['FREQ=DAILY;FREQ=DAILY', 'duplicate'], ['FREQ=DAILY;INTERVAL=0', 'value'], ['FREQ=MONTHLY;BYMONTHDAY=32', 'value'],
      ['FREQ=MONTHLY;BYDAY=0MO', 'value'], ['FREQ=DAILY;COUNT=1;UNTIL=20270101', 'countUntil'], ['FREQ=WEEKLY;BYDAY=1MO', 'ordinal'],
      ['FREQ=YEARLY;BYWEEKNO=2;BYDAY=1MO', 'ordinal'], ['FREQ=WEEKLY;BYMONTHDAY=1', 'monthDayWeekly'], ['FREQ=MONTHLY;BYYEARDAY=1', 'yearDay'],
      ['FREQ=MONTHLY;BYWEEKNO=1', 'weekNo'], ['FREQ=MONTHLY;BYSETPOS=1', 'setPos'], ['FREQ=DAILY;UNTIL=20270230', 'value'],
    ];
    for (const [text, expected] of bad) expect([text, code(() => parseRule(text))]).toEqual([text, expected]);
    expect(code(() => numberList('BYMONTHDAY', 'uno'))).toBe('value');
    expect(numberList('BYMONTHDAY', ' 15, 1 -1 ')).toEqual([-1, 1, 15]);
  });
  it('scrive la regola in forma canonica', () => {
    const text = 'FREQ=MONTHLY;INTERVAL=2;BYMONTH=1,3;BYDAY=-1SU,2TU;COUNT=4;WKST=SU';
    expect(formatRule(parseRule('rrule:' + text.toLowerCase()))).toBe(text);
  });
});

describe('DTSTART, UNTIL ed .ics', () => {
  it('UNTIL prende il tipo di DTSTART', () => {
    const date = { y: 2027, mo: 3, d: 1, time: null, utc: false };
    expect(coherentUntil(date, true, 'floating')).toEqual(date);
    expect(coherentUntil(date, false, 'floating')).toEqual({ ...date, time: 86_399_000 });
    // Roma a marzo è UTC+1
    expect(coherentUntil(date, false, 'Europe/Rome')).toEqual({ ...date, time: 82_799_000, utc: true });
    expect(coherentUntil({ ...date, time: 0, utc: true }, true, 'UTC')).toEqual(date);
  });
  it('legge un blocco iCalendar con VTIMEZONE ed EXDATE', () => {
    const p = parseBlock(
      'BEGIN:VTIMEZONE\nDTSTART:19700101T000000\nRRULE:FREQ=YEARLY\nEND:VTIMEZONE\nDTSTART;TZID=Europe/Rome:20270104T090000\nRRULE:FREQ=WEEKLY;\n COUNT=3\nEXDATE:20270111T080000Z',
    );
    expect(formatRule(p.rule)).toBe('FREQ=WEEKLY;COUNT=3');
    expect(p.start).toEqual({ day: parseDay('2027-01-04'), time: 32_400_000, allDay: false, zone: 'Europe/Rome' });
    expect(p.exdates.map(isoDate)).toEqual(['2027-01-11']);
    expect(code(() => parseBlock('DTSTART;TZID=Luna/Base:20270101T000000\nRRULE:FREQ=DAILY'))).toBe('zone');
    expect(code(() => parseBlock('DTSTART:domani\nRRULE:FREQ=DAILY'))).toBe('date');
  });
  it('date scritte a mano', () => {
    expect(parseExdates('2027-01-02, 20270101\nieri').bad).toEqual(['ieri']);
    expect(parseExdates('2027-01-02 2027-01-02').days.length).toBe(1);
  });
  it('genera il file', () => {
    const rule = parseRule('FREQ=WEEKLY;COUNT=3');
    const s = start('2027-01-04', { zone: 'Europe/Rome' });
    const ics = buildIcs({ title: 'Riunione; sala, 1', duration: 45, start: s, rule, exdates: [parseDay('2027-01-11')!] }, 0);
    for (const line of [
      'BEGIN:VTIMEZONE', 'DTSTART;TZID=Europe/Rome:20270104T090000', 'DURATION:PT45M', 'RRULE:FREQ=WEEKLY;COUNT=3',
      'EXDATE;TZID=Europe/Rome:20270111T090000', 'SUMMARY:Riunione\\; sala\\, 1', 'DTSTAMP:19700101T000000Z',
    ]) expect(ics).toContain(line + '\r\n');
    expect(ruleLines(rule, { ...s, allDay: true }, [])[0]).toBe('DTSTART;VALUE=DATE:20270104');
  });
});

describe('modulo', () => {
  it('andata e ritorno senza perdite', () => {
    for (const text of [
      'FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=-1,15;BYDAY=-1SU,2TU;COUNT=4',
      'FREQ=WEEKLY;BYDAY=MO,FR;UNTIL=20270301T080000Z;WKST=SU',
      'FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO;UNTIL=20300101T225959Z',
    ]) {
      const form = formFromRule(parseRule(text), false, 'Europe/Rome');
      expect(formatRule(ruleFromForm(form, false, 'Europe/Rome'))).toBe(text);
    }
  });
  it('ignora i campi che la frequenza non ammette', () => {
    const form = formFromRule(parseRule('FREQ=MONTHLY;BYMONTHDAY=1;BYDAY=1MO'), false, 'UTC');
    expect(formatRule(ruleFromForm({ ...form, freq: 'WEEKLY' }, false, 'UTC'))).toBe('FREQ=WEEKLY');
    expect(code(() => ruleFromForm({ ...form, end: 'until', untilDate: '' }, false, 'UTC'))).toBe('value');
  });
});

describe('spiegazione', () => {
  const words = (lang: 'it' | 'en'): Words => ({
    t: (key, params = {}) => Object.entries(params).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), (RRL_DICTIONARIES[lang][key] ?? key).replace(/\{n\|([^|{}]*)\|([^|{}]*)\}/, (_a, one: string, other: string) => (params['n'] === 1 ? one : other))),
    month: (m) => ['gennaio', 'febbraio', 'marzo'][m - 1],
    weekday: (d) => ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'][d],
    date: isoDate,
  });
  it('a parole', () => {
    const s = start('2027-01-04');
    expect(explain(parseRule('FREQ=WEEKLY;INTERVAL=2;COUNT=10'), s, words('it'))).toBe('Ogni 2 settimane, di lunedì, per 10 volte.');
    expect(explain(parseRule('FREQ=MONTHLY;BYDAY=-1SU'), s, words('it'))).toBe('Ogni mese, l\'ultima domenica del mese.');
    expect(explain(parseRule('FREQ=MONTHLY;BYDAY=2TU;UNTIL=20270301'), s, words('it'))).toBe('Ogni mese, il 2º martedì del mese, fino al 2027-03-01.');
    expect(explain(newRule('DAILY'), s, words('en'))).toBe('Every day.');
    for (const [n, text] of [[1, '1st'], [2, '2nd'], [3, '3rd'], [11, '11th'], [20, '20th'], [22, '22nd']] as const) {
      expect(explain(parseRule(`FREQ=YEARLY;BYDAY=${n}MO`), s, words('en'))).toContain(`the ${text} `);
    }
  });
  it('le due lingue hanno le stesse chiavi', () => {
    expect(Object.keys(RRL_DICTIONARIES.en).sort()).toEqual(Object.keys(RRL_DICTIONARIES.it).sort());
  });
});
