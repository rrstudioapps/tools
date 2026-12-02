// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { nationalHolidays, parseIso, toDayNo, toIso, weekday } from '../calcolo-giorni-lavorativi/workdays';
import {
  HOLIDAY_KEY_LIST,
  allBridges,
  bestBridges,
  buildIcs,
  classicBridges,
  daysInYear,
  holidayKind,
  easterDay,
  icsEscape,
  icsFold,
  isLeapYear,
  isValidYear,
  leaveCombinations,
  pageYears,
  workdaysByMonth,
  yearHolidays,
  yearOfIso,
} from './ponti-e-festivita';

const day = (iso: string): number => {
  const n = parseIso(iso);
  if (n === null) throw new Error('data non valida ' + iso);
  return n;
};
const isoList = (days: number[]): string[] => days.map(toIso);

describe('elenco delle festività', () => {
  it('2027: giorni della settimana e festività nel fine settimana', () => {
    const h = yearHolidays(2027);
    expect(h).toHaveLength(13);
    const by = Object.fromEntries(h.map((x) => [x.key, x]));
    expect(by['capodanno'].weekday).toBe(5); // venerdì
    expect(by['pasqua'].iso).toBe('2027-03-28');
    expect(by['pasqua'].weekend).toBe(true); // domenica
    expect(by['pasquetta'].weekday).toBe(1);
    expect(by['liberazione'].weekend).toBe(true); // 25 aprile 2027 = domenica
    expect(by['lavoro'].weekend).toBe(true); // 1 maggio 2027 = sabato
    expect(by['ferragosto'].weekend).toBe(true); // domenica
    expect(by['san-francesco'].iso).toBe('2027-10-04');
    expect(by['san-francesco'].weekend).toBe(false); // lunedì
    expect(h.filter((x) => x.weekend).map((x) => x.key)).toEqual(['pasqua', 'liberazione', 'lavoro', 'ferragosto', 'natale', 'santo-stefano']);
    expect(h.map((x) => x.day)).toEqual([...h.map((x) => x.day)].sort((a, b) => a - b));
  });
  it('riusa nationalHolidays: stesse date, 12 festività fino al 2025 e 13 dal 2026', () => {
    for (const y of [2024, 2025, 2026, 2027, 2030]) {
      expect(yearHolidays(y).map((x) => x.day)).toEqual(nationalHolidays(y).map((x) => x.day));
    }
    expect(yearHolidays(2025)).toHaveLength(12);
    expect(yearHolidays(2026)).toHaveLength(13);
    expect(yearHolidays(2025).some((x) => x.key === 'san-francesco')).toBe(false);
  });
  it('ogni festività di ogni anno ha una chiave nota e le chiavi sono tutte usate', () => {
    const used = new Set<string>();
    for (let y = 1990; y <= 2100; y++) for (const h of yearHolidays(y)) used.add(h.key);
    expect([...used].sort()).toEqual([...HOLIDAY_KEY_LIST].sort());
  });
  it('Pasqua più precoce (2285, 22 marzo) e più tarda (2038, 25 aprile)', () => {
    expect(toIso(easterDay(2285))).toBe('2285-03-22');
    const late = yearHolidays(2038);
    expect(toIso(easterDay(2038))).toBe('2038-04-25');
    // Pasqua e 25 aprile nello stesso giorno: due festività, un solo giorno
    expect(late.filter((h) => h.iso === '2038-04-25').map((h) => h.key).sort()).toEqual(['liberazione', 'pasqua']);
    expect(late.find((h) => h.key === 'pasquetta')!.iso).toBe('2038-04-26');
    expect(yearHolidays(2285).find((h) => h.key === 'pasqua')!.iso).toBe('2285-03-22');
  });
  it('anni bisestili e validità degli anni', () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(daysInYear(2028)).toBe(366);
    expect(daysInYear(2027)).toBe(365);
    expect(isValidYear(2027)).toBe(true);
    expect(isValidYear(1500)).toBe(false);
    expect(isValidYear(2027.5)).toBe(false);
    expect(yearOfIso('2027-03-01')).toBe(2027);
    expect(yearOfIso('27-03-01')).toBeNaN();
  });
  it('anni delle pagine: anno di build e due successivi, poi fino al 2030', () => {
    expect(pageYears(2026)).toEqual([2026, 2027, 2028, 2029, 2030]);
    expect(pageYears(2029)).toEqual([2029, 2030, 2031]);
    expect(pageYears(2031)).toEqual([2031, 2032, 2033]);
  });
});

describe('ponti classici (martedì o giovedì)', () => {
  it('2026: Capodanno di giovedì, Epifania, 2 giugno e Immacolata di martedì = 1 giorno di ferie per 4 liberi', () => {
    const c = classicBridges(2026);
    expect(c.map((x) => x.holiday.key)).toEqual(['capodanno', 'epifania', 'repubblica', 'immacolata']);
    for (const b of c) {
      expect(b.free).toBe(4);
      expect(b.end - b.start + 1).toBe(4);
    }
    const rep = c.find((x) => x.holiday.key === 'repubblica')!;
    expect(toIso(rep.leave)).toBe('2026-06-01'); // lunedì
    expect([toIso(rep.start), toIso(rep.end)]).toEqual(['2026-05-30', '2026-06-02']); // sabato → martedì
    const cap = c.find((x) => x.holiday.key === 'capodanno')!;
    expect(toIso(cap.leave)).toBe('2026-01-02'); // venerdì
    expect([toIso(cap.start), toIso(cap.end)]).toEqual(['2026-01-01', '2026-01-04']); // giovedì → domenica
  });
  it('2027: nessuna festa di martedì o giovedì, quindi nessun ponte classico; le feste di domenica non sono ponti', () => {
    expect(classicBridges(2027)).toEqual([]);
    const sunday = yearHolidays(2027).filter((h) => h.weekday === 0);
    expect(sunday.length).toBeGreaterThan(0);
    for (const h of sunday) {
      // nessun periodo con ferie ha come unica ragione una domenica festiva: tutti contengono un'altra festa o il lunedì dopo
      expect(classicBridges(2027).some((b) => b.holiday.key === h.key)).toBe(false);
    }
  });
  it('25 aprile 2028 è di martedì: ponte con le ferie di lunedì 24', () => {
    const b = classicBridges(2028).find((x) => x.holiday.key === 'liberazione')!;
    expect(toIso(b.leave)).toBe('2028-04-24');
    expect(toIso(b.start)).toBe('2028-04-22');
  });
  it('se il lunedì è già festivo non è un ponte: 26 dicembre 2028 (martedì) dopo il Natale di lunedì', () => {
    // 2028: 25 dicembre lunedì, 26 martedì: il lunedì è festa, nessun giorno di ferie da prendere
    expect(classicBridges(2028).some((b) => b.holiday.key === 'santo-stefano')).toBe(false);
  });
});

describe('tipo di festività', () => {
  it('2027: sabato, domenica, lunedì, mercoledì', () => {
    const kind = (k: string) => {
      const h = yearHolidays(2027).find((x) => x.key === k)!;
      return holidayKind(h, 2027);
    };
    expect(kind('lavoro')).toBe('saturday');
    expect(kind('liberazione')).toBe('sunday');
    expect(kind('pasqua')).toBe('sunday');
    expect(kind('pasquetta')).toBe('long');
    expect(kind('capodanno')).toBe('long'); // venerdì
    expect(kind('epifania')).toBe('midweek');
  });
  it('2026: martedì e giovedì sono ponti; il 26 dicembre 2028 (martedì dopo il Natale di lunedì) è già collegato', () => {
    const h26 = yearHolidays(2026);
    expect(holidayKind(h26.find((x) => x.key === 'epifania')!, 2026)).toBe('bridge');
    expect(holidayKind(h26.find((x) => x.key === 'capodanno')!, 2026)).toBe('bridge');
    const h28 = yearHolidays(2028);
    expect(holidayKind(h28.find((x) => x.key === 'santo-stefano')!, 2028)).toBe('linked');
  });
});

describe('combinazioni e classifica', () => {
  it('2026: ferie → giorni liberi crescenti e senza buchi di logica', () => {
    const c = leaveCombinations(2026);
    expect(c[0].leaveCount).toBe(1);
    expect(c[0].free).toBe(4);
    for (let i = 1; i < c.length; i++) {
      expect(c[i].leaveCount).toBeGreaterThan(c[i - 1].leaveCount);
      expect(c[i].free).toBeGreaterThanOrEqual(c[i - 1].free);
    }
    for (const b of c) {
      expect(b.free).toBe(b.end - b.start + 1);
      expect(b.leave).toHaveLength(b.leaveCount);
      // ferie solo in giorni feriali non festivi e dentro il periodo
      for (const d of b.leave) {
        expect(weekday(d)).toBeGreaterThan(0);
        expect(weekday(d)).toBeLessThan(6);
        expect(d >= b.start && d <= b.end).toBe(true);
      }
    }
  });
  it('a cavallo d’anno: Natale 2027 → Epifania 2028 = 8 giorni di ferie per 13 liberi', () => {
    const b = allBridges(2027).find((x) => toIso(x.start) === '2027-12-25' && toIso(x.end) === '2028-01-06')!;
    expect(b).toBeDefined();
    expect(b.leaveCount).toBe(8);
    expect(b.free).toBe(13);
    expect(isoList(b.leave)).toEqual([
      '2027-12-27', '2027-12-28', '2027-12-29', '2027-12-30', '2027-12-31', '2028-01-03', '2028-01-04', '2028-01-05',
    ]);
    expect(b.holidays).toEqual(['natale', 'santo-stefano']); // solo le feste dell'anno 2027
    // 5 giorni di ferie bastano per 9 liberi fino al 2 gennaio
    const short = allBridges(2027).find((x) => toIso(x.start) === '2027-12-25' && toIso(x.end) === '2028-01-02')!;
    expect([short.leaveCount, short.free]).toEqual([5, 9]);
  });
  it('a cavallo d’anno, dal lato di gennaio: il periodo nato a dicembre compare nell’anno dopo', () => {
    // 2027: Capodanno di venerdì dopo un Natale di sabato: 25 dicembre 2026 (venerdì) → 6 gennaio 2027
    const b = allBridges(2027).find((x) => x.start < toDayNo(2027, 1, 1) && x.end >= toDayNo(2027, 1, 6));
    expect(b).toBeDefined();
    expect(b!.holidays).toContain('capodanno');
    expect(b!.holidays).toContain('epifania');
  });
  it('ogni periodo parte e finisce in un giorno libero ed è preceduto e seguito da un giorno lavorativo', () => {
    for (const y of [2026, 2027, 2028, 2038]) {
      const all = new Set<number>();
      for (const yy of [y - 1, y, y + 1]) for (const h of nationalHolidays(yy)) all.add(h.day);
      const off = (d: number) => weekday(d) === 0 || weekday(d) === 6 || all.has(d);
      for (const b of allBridges(y)) {
        expect(off(b.start) && off(b.end)).toBe(true);
        expect(off(b.start - 1) || off(b.end + 1)).toBe(false);
        expect(b.leaveCount).toBeGreaterThanOrEqual(1);
        expect(b.leaveCount).toBeLessThanOrEqual(8);
        // ogni giorno del periodo è libero o è una delle ferie
        for (let d = b.start; d <= b.end; d++) expect(off(d) || b.leave.includes(d)).toBe(true);
      }
    }
  });
  it('classifica 2026: in testa i ponti da 4 giorni con 1 di ferie, senza periodi sovrapposti', () => {
    const best = bestBridges(2026);
    expect(best.length).toBeGreaterThan(3);
    expect(best[0].leaveCount).toBe(1);
    expect(best[0].free).toBe(4);
    for (let i = 1; i < best.length; i++) expect(best[i].ratio).toBeLessThanOrEqual(best[i - 1].ratio);
    for (let i = 0; i < best.length; i++) {
      for (let j = i + 1; j < best.length; j++) {
        expect(best[i].start <= best[j].end && best[j].start <= best[i].end).toBe(false);
      }
    }
  });
  it('un anno con la Pasqua più tarda (2038): niente doppi conteggi con il 25 aprile', () => {
    const b = allBridges(2038).filter((x) => x.holidays.includes('pasqua'));
    expect(b.length).toBeGreaterThan(0);
    for (const x of b) expect(x.holidays.filter((k) => k === 'liberazione')).toHaveLength(1);
    expect(b[0].holidays).toEqual(expect.arrayContaining(['pasqua', 'liberazione', 'pasquetta']));
  });
  it('feste vicine: 25 aprile e 1° maggio 2028 (martedì e lunedì) in un solo periodo', () => {
    // 25 aprile 2028 martedì, 1 maggio 2028 lunedì: ferie 26,27,28? lunedì 24 + 26-28 → 24 aprile … 1 maggio
    const b = allBridges(2028).find((x) => toIso(x.start) === '2028-04-22' && x.holidays.includes('liberazione') && x.holidays.includes('lavoro'));
    expect(b).toBeDefined();
    expect(toIso(b!.start)).toBe('2028-04-22');
    expect(toIso(b!.end)).toBe('2028-05-01');
    expect(b!.leaveCount).toBe(4); // 24, 26, 27, 28 aprile
    expect(b!.free).toBe(10);
  });
});

describe('giorni lavorativi per mese e per anno', () => {
  it('2027: 254 giorni lavorativi (261 feriali meno 7 festività in feriale)', () => {
    const w = workdaysByMonth(2027);
    expect(w.months).toHaveLength(12);
    expect(w.total.weekdays).toBe(261);
    expect(w.total.holidaysOnWeekdays).toBe(7);
    expect(w.total.workdays).toBe(254);
    expect(w.months.reduce((a, m) => a + m.workdays, 0)).toBe(254);
    expect(w.months[9].holidaysOnWeekdays).toBe(1); // ottobre: il 4 ottobre è un lunedì
    expect(w.months[1].workdays).toBe(20); // febbraio 2027 (28 giorni)
  });
  it('2025, senza il 4 ottobre: il 2026 ne ha una in più nell’elenco ma non nei feriali (di domenica)', () => {
    const w25 = workdaysByMonth(2025);
    expect(w25.months[9].holidaysOnWeekdays).toBe(0);
    const w26 = workdaysByMonth(2026);
    expect(yearHolidays(2026).some((h) => h.key === 'san-francesco' && h.weekend)).toBe(true);
    expect(w26.months[9].holidaysOnWeekdays).toBe(0); // 4 ottobre 2026 = domenica
    expect(w26.total.workdays).toBe(254);
  });
  it('2028 bisestile: 29 febbraio di martedì, 249 giorni lavorativi', () => {
    const w = workdaysByMonth(2028);
    expect(w.months[1].weekdays).toBe(21);
    expect(w.months[1].workdays).toBe(21);
    expect(w.total.weekdays).toBe(260);
    expect(w.total.workdays).toBe(249);
    expect(workdaysByMonth(2100).months[1].weekdays).toBe(20); // 2100 non è bisestile
  });
  it('ogni mese: feriali meno festività in feriale', () => {
    for (const y of [2026, 2027, 2028, 2030]) {
      for (const m of workdaysByMonth(y).months) expect(m.workdays).toBe(m.weekdays - m.holidaysOnWeekdays);
    }
  });
});

describe('esportazione .ics', () => {
  const opts = { year: 2027, calendarName: 'Festività 2027', summary: (h: { name: string }) => h.name };
  const ics = buildIcs(opts);
  it('struttura: righe CRLF, un evento per festività, eventi di un giorno intero e liberi', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.includes('\n') && ics.replace(/\r\n/g, '').includes('\n')).toBe(false); // nessun LF isolato
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(13);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(13);
    expect(ics.match(/TRANSP:TRANSPARENT/g)).toHaveLength(13);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270328\r\nDTEND;VALUE=DATE:20270329\r\nSUMMARY:Pasqua');
    expect(ics).toContain('DTSTART;VALUE=DATE:20271226\r\nDTEND;VALUE=DATE:20271227\r\n'); // Santo Stefano
    expect(ics).not.toMatch(/DTSTART:\d/); // mai con orario
  });
  it('UID stabili, unici e indipendenti dalla lingua; lo stesso anno dà lo stesso file', () => {
    const uids = [...ics.matchAll(/UID:(.+)\r\n/g)].map((m) => m[1]);
    expect(uids).toHaveLength(13);
    expect(new Set(uids).size).toBe(13);
    expect(uids).toContain('festivita-2027-pasqua@tools.rrstudio.app');
    expect(buildIcs(opts)).toBe(ics);
    const en = buildIcs({ ...opts, summary: (h) => 'EN ' + h.name });
    expect([...en.matchAll(/UID:(.+)\r\n/g)].map((m) => m[1])).toEqual(uids);
    expect(en).not.toBe(ics);
  });
  it('2038: Pasqua e 25 aprile nello stesso giorno hanno UID diversi', () => {
    const x = buildIcs({ ...opts, year: 2038 });
    const uids = [...x.matchAll(/UID:(.+)\r\n/g)].map((m) => m[1]);
    expect(new Set(uids).size).toBe(uids.length);
  });
  it('escape e righe piegate a 75 ottetti', () => {
    expect(icsEscape('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    const long = 'SUMMARY:' + 'è'.repeat(80);
    const folded = icsFold(long);
    const enc = new TextEncoder();
    for (const l of folded.split('\r\n')) expect(enc.encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').slice(1).every((l) => l.startsWith(' '))).toBe(true);
    // la piegatura non spezza un carattere e il testo si ricompone
    expect(folded.replace(/\r\n /g, '')).toBe(long);
    expect(icsFold('breve')).toBe('breve');
  });
  it('la descrizione facoltativa viene scritta con escape', () => {
    const d = buildIcs({ ...opts, description: (h) => `Festa, ${h.name}` });
    expect(d).toContain('DESCRIPTION:Festa\\, Capodanno');
  });
});
