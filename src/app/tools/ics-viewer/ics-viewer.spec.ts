// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ICW_DICTIONARIES } from './ics-viewer.i18n';
import {
  csvCell, decodeIcs, describeRule, ianaZone, isoWall, matches, occurrences, parseCalendar, parseDateValue, parseDuration, parseLine, parseRule,
  ruleDates, shownSpan, toCsv, unescapeText, type Calendar,
} from './ics-viewer';

const wrap = (...lines: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n');
const vevent = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');

function calendar(text: string): Calendar {
  const r = parseCalendar(text);
  if (!r.ok) throw new Error(r.error);
  return r.calendar;
}

/** Date (AAAAMMGG) della serie con DTSTART alle 9:00, al più `max`. */
function dates(start: string, rrule: string, max = 50): string[] {
  const rule = parseRule(rrule)!;
  const until = rule.until;
  const out: string[] = [];
  for (const wall of ruleDates(parseDateValue(start + 'T090000')!.wall, rule, (w) => !!until && w > until.wall)) {
    out.push(isoWall(wall, true).replace(/-/g, ''));
    if (out.length >= max) break;
  }
  return out;
}

describe('ricorrenze: esempi di RFC 5545 §3.8.5.3', () => {
  it('ogni giorno per 10 volte', () => {
    expect(dates('19970902', 'FREQ=DAILY;COUNT=10')).toEqual(
      ['19970902', '19970903', '19970904', '19970905', '19970906', '19970907', '19970908', '19970909', '19970910', '19970911'],
    );
  });
  it('ogni 10 giorni, 5 volte', () => {
    expect(dates('19970902', 'FREQ=DAILY;INTERVAL=10;COUNT=5')).toEqual(['19970902', '19970912', '19970922', '19971002', '19971012']);
  });
  it('ogni settimana fino al 24 dicembre 1997', () => {
    const d = dates('19970902', 'FREQ=WEEKLY;UNTIL=19971224T000000Z');
    expect(d).toHaveLength(17);
    expect(d.at(-1)).toBe('19971223');
  });
  it('WKST cambia il risultato', () => {
    expect(dates('19970805', 'FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=MO')).toEqual(['19970805', '19970810', '19970819', '19970824']);
    expect(dates('19970805', 'FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=SU')).toEqual(['19970805', '19970817', '19970819', '19970831']);
  });
  it('primo venerdì del mese per 10 volte', () => {
    expect(dates('19970905', 'FREQ=MONTHLY;COUNT=10;BYDAY=1FR')).toEqual(
      ['19970905', '19971003', '19971107', '19971205', '19980102', '19980206', '19980306', '19980403', '19980501', '19980605'],
    );
  });
  it('penultimo lunedì e terzultimo giorno del mese', () => {
    expect(dates('19970922', 'FREQ=MONTHLY;COUNT=6;BYDAY=-2MO')).toEqual(['19970922', '19971020', '19971117', '19971222', '19980119', '19980216']);
    expect(dates('19970928', 'FREQ=MONTHLY;BYMONTHDAY=-3', 6)).toEqual(['19970928', '19971029', '19971128', '19971229', '19980129', '19980226']);
  });
  it('giugno e luglio ogni anno, giorno preso da DTSTART', () => {
    expect(dates('19970610', 'FREQ=YEARLY;COUNT=10;BYMONTH=6,7', 4)).toEqual(['19970610', '19970710', '19980610', '19980710']);
  });
  it('il ventesimo lunedì dell\'anno', () => {
    expect(dates('19970519', 'FREQ=YEARLY;BYDAY=20MO', 3)).toEqual(['19970519', '19980518', '19990517']);
  });
  it('ogni martedì, un mese sì e uno no', () => {
    expect(dates('19970902', 'FREQ=MONTHLY;INTERVAL=2;BYDAY=TU', 7)).toEqual(['19970902', '19970909', '19970916', '19970923', '19970930', '19971104', '19971111']);
  });
  it('venerdì 13', () => {
    expect(dates('19970902', 'FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13', 6).slice(1)).toEqual(['19980213', '19980313', '19981113', '19990813', '20001013']);
  });
  it('BYSETPOS: penultimo giorno feriale del mese', () => {
    expect(dates('19970929', 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-2', 4)).toEqual(['19970929', '19971030', '19971127', '19971230']);
  });
  it('salta i giorni che non esistono e si ferma sulle regole impossibili', () => {
    expect(dates('20260131', 'FREQ=MONTHLY;COUNT=3')).toEqual(['20260131', '20260331', '20260531']);
    expect(dates('20240229', 'FREQ=YEARLY;COUNT=2')).toEqual(['20240229', '20280229']);
    expect(dates('20260101', 'FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30')).toEqual(['20260101']);
  });
  it('rifiuta le regole che non calcola o non valide', () => {
    for (const r of ['FREQ=HOURLY', 'FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO', 'FREQ=DAILY;INTERVAL=0', 'INTERVAL=2', 'FREQ=DAILY;BYDAY=XX', 'FREQ=DAILY;UNTIL=domani']) {
      expect(parseRule(r)).toBeNull();
    }
  });
});

describe('lettura', () => {
  it('righe, parametri fra virgolette e testo con sequenze di escape', () => {
    expect(parseLine('ATTENDEE;CN="Rossi; Mario: capo":mailto:a@b.it')).toEqual({ name: 'ATTENDEE', params: { CN: 'Rossi; Mario: capo' }, value: 'mailto:a@b.it' });
    expect(parseLine('senza due punti')).toBeNull();
    expect(unescapeText('a\\, b\\; c\\nd \\\\n')).toBe('a, b; c\nd \\n');
  });
  it('ricompone le righe piegate anche a metà di un carattere', () => {
    const bytes = new TextEncoder().encode('SUMMARY:caffè\r\n');
    const cut = bytes.length - 3; // fra i due byte di «è»
    const folded = new Uint8Array([...bytes.slice(0, cut), 13, 10, 32, ...bytes.slice(cut)]);
    expect(decodeIcs(folded)).toBe('SUMMARY:caffè\r\n');
  });
  it('date e durate', () => {
    expect(parseDateValue('20260230')).toBeNull();
    expect(parseDateValue('19970714T173000Z')).toMatchObject({ utc: true, dateOnly: false });
    expect(parseDuration('P15DT5H0M20S')).toBe(((15 * 24 + 5) * 3600 + 20) * 1000);
    expect(parseDuration('P7W')).toBe(49 * 86_400_000);
    expect(parseDuration('P')).toBeNull();
  });
  it('errori', () => {
    expect(parseCalendar('  ')).toEqual({ ok: false, error: 'empty' });
    expect(parseCalendar('ciao')).toEqual({ ok: false, error: 'notCalendar' });
    expect(parseCalendar(wrap())).toEqual({ ok: false, error: 'noEvents' });
    expect(parseCalendar(wrap(vevent('SUMMARY:senza data')))).toEqual({ ok: false, error: 'noEvents' });
  });
  it('ordina, conta gli scartati e legge il nome del calendario', () => {
    const c = calendar(wrap('X-WR-CALNAME:Lavoro', vevent('DTSTART:20260302T100000Z', 'SUMMARY:B'), vevent('DTSTART:20260301T100000Z', 'SUMMARY:A'), vevent('SUMMARY:x')));
    expect(c.events.map((e) => e.title)).toEqual(['A', 'B']);
    expect(c.skipped).toBe(1);
    expect(c.name).toBe('Lavoro');
    expect(matches(c.events[0], 'a')).toBe(true);
    expect(matches(c.events[0], 'zzz')).toBe(false);
  });
});

describe('fusi', () => {
  const span = (c: Calendar, mode: 'original' | 'utc' | 'local', i = 0) => {
    const e = c.events[i];
    const s = shownSpan(e.start.wall, e, c.zones, mode, 'America/New_York');
    return `${isoWall(s.start.wall, e.start.dateOnly)} > ${isoWall(s.end.wall, e.start.dateOnly)} ${s.start.zone}`;
  };
  it('TZID IANA, anche con prefisso', () => {
    const c = calendar(wrap(vevent('DTSTART;TZID=Europe/Rome:20260701T100000', 'DTEND;TZID=Europe/Rome:20260701T113000')));
    expect(span(c, 'utc')).toBe('2026-07-01 08:00 > 2026-07-01 09:30 UTC');
    expect(span(c, 'local')).toBe('2026-07-01 04:00 > 2026-07-01 05:30 America/New_York');
    expect(ianaZone('/mozilla.org/20050126_1/Europe/Rome')).toBe('Europe/Rome');
  });
  it('la fine tiene conto del cambio d\'ora durante l\'evento', () => {
    const c = calendar(wrap(vevent('DTSTART;TZID=Europe/Rome:20260328T220000', 'DURATION:PT8H')));
    expect(span(c, 'original')).toBe('2026-03-28 22:00 > 2026-03-29 07:00 Europe/Rome');
  });
  it('TZID definito solo dal VTIMEZONE (stile Outlook), ora solare e legale', () => {
    const tz = [
      'BEGIN:VTIMEZONE', 'TZID:W. Europe Standard Time',
      'BEGIN:STANDARD', 'DTSTART:16011028T030000', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'END:STANDARD',
      'BEGIN:DAYLIGHT', 'DTSTART:16010325T020000', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'END:DAYLIGHT',
      'END:VTIMEZONE',
    ].join('\r\n');
    const c = calendar(wrap(tz, ...['20260115', '20260715', '20261025', '20260329'].map((d) => vevent(`DTSTART;TZID=W. Europe Standard Time:${d}T120000`))));
    expect(c.unknownZones).toEqual([]);
    expect(c.events.map((_, i) => span(c, 'utc', i).slice(0, 16))).toEqual(['2026-01-15 11:00', '2026-03-29 10:00', '2026-07-15 10:00', '2026-10-25 11:00']);
  });
  it('fuso ignoto e ora locale restano come scritti; tutto il giorno con fine esclusa', () => {
    const c = calendar(wrap(vevent('DTSTART;TZID=Boh:20260101T100000'), vevent('DTSTART;VALUE=DATE:20260105', 'DTEND;VALUE=DATE:20260108')));
    expect(c.unknownZones).toEqual(['Boh']);
    expect(span(c, 'utc', 0)).toBe('2026-01-01 10:00 > 2026-01-01 10:00 Boh');
    expect(span(c, 'utc', 1)).toBe('2026-01-05 > 2026-01-07 ');
  });
});

describe('occorrenze', () => {
  const list = (c: Calendar, from: string, n = 10) => occurrences(c.events[0], c, parseDateValue(from)!.wall, n).map((w) => isoWall(w, false));
  it('EXDATE, RECURRENCE-ID e data di partenza', () => {
    const c = calendar(wrap(
      vevent('UID:1', 'DTSTART;TZID=Europe/Rome:20260302T090000', 'RRULE:FREQ=DAILY;COUNT=5', 'EXDATE;TZID=Europe/Rome:20260303T090000'),
      vevent('UID:1', 'RECURRENCE-ID;TZID=Europe/Rome:20260304T090000', 'DTSTART;TZID=Europe/Rome:20260304T150000'),
    ));
    expect(list(c, '20260101')).toEqual(['2026-03-02 09:00', '2026-03-05 09:00', '2026-03-06 09:00']);
    expect(list(c, '20260306')).toEqual(['2026-03-06 09:00']);
  });
  it('UNTIL in UTC confrontato come istante', () => {
    const c = calendar(wrap(vevent('DTSTART;TZID=America/New_York:19970902T090000', 'RRULE:FREQ=DAILY;UNTIL=19970904T130000Z')));
    expect(list(c, '19970101')).toEqual(['1997-09-02 09:00', '1997-09-03 09:00', '1997-09-04 09:00']);
  });
  it('RDATE si aggiunge e le date passate non compaiono', () => {
    const c = calendar(wrap(vevent('DTSTART:20260110T100000', 'RDATE:20260120T100000,20260101T100000')));
    expect(list(c, '20260105')).toEqual(['2026-01-10 10:00', '2026-01-20 10:00']);
  });
});

describe('parole e CSV', () => {
  const say = (lang: 'it' | 'en', rule: string) =>
    describeRule(
      parseRule(rule)!,
      (k, p) => (ICW_DICTIONARIES[lang][k] ?? k).replace(/\{(\w+)\}/g, (_, n: string) => String(p?.[n])),
      lang === 'it' ? 'it-IT' : 'en-GB',
    );
  it('spiega la regola nelle due lingue', () => {
    expect(say('it', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=8')).toBe('Ogni 2 settimane, di lunedì e mercoledì, per 8 volte');
    expect(say('it', 'FREQ=MONTHLY;BYDAY=-1SU')).toBe('Ogni mese, l\'ultima domenica');
    expect(say('en', 'FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=1;UNTIL=20300301')).toBe('Every year, in March, on these days of the month: day 1, until 1 March 2030');
  });
  it('CSV: virgolette e formule neutralizzate', () => {
    expect(csvCell('=1+1', ',')).toBe("'=1+1");
    expect(csvCell('a;b', ';')).toBe('"a;b"');
    expect(toCsv([['a', 'b "c"']], ',')).toBe('a,"b ""c"""\r\n');
  });
});
