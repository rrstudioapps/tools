// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ZONES,
  buildContact, buildEvent, cleanText, escapeText, foldLine, formattedName, hashHex, isEmail, isPhone, isValidZone,
  normalizeUrl, zonedToUtcMs, type ContactInput, type EventInput,
} from './ics-vcard-generator';

const NOW = Date.UTC(2026, 0, 2, 3, 4, 5);
function ev(over: Partial<EventInput> = {}): EventInput {
  return {
    title: 'Riunione', location: '', description: '', allDay: false, startDate: '2026-03-05', startTime: '10:00', endDate: '',
    endTime: '', zone: 'floating', reminder: 'none', freq: 'none', interval: '1', repeatEnd: 'never', count: '10', until: '', ...over,
  };
}
function ct(over: Partial<ContactInput> = {}): ContactInput {
  return {
    version: '3.0', given: 'Mario', family: 'Rossi', org: '', title: '', phones: [], emails: [], addressType: 'work', street: '',
    city: '', region: '', postcode: '', country: '', url: '', note: '', ...over,
  };
}
const lines = (r: { ok: boolean; text?: string }) => (r.text ?? '').split('\r\n');
const octets = (s: string) => new TextEncoder().encode(s).length;

describe('escape e piegatura', () => {
  it('escape di backslash, punto e virgola, virgola e a capo', () => {
    expect(escapeText('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne');
    expect(escapeText('a\r\nb\rc')).toBe('a\\nb\\nc');
    expect(escapeText('')).toBe('');
  });
  it('toglie i caratteri di controllo', () => {
    expect(cleanText('a\u0000b\u0007c\td')).toBe('abcd');
    expect(escapeText('x\u001by')).toBe('xy');
  });
  it('piega a 75 ottetti con spazio di continuazione, anche con caratteri multibyte', () => {
    const long = 'SUMMARY:' + 'a'.repeat(200);
    const folded = foldLine(long).split('\r\n');
    expect(folded.length).toBeGreaterThan(2);
    for (const l of folded) expect(octets(l)).toBeLessThanOrEqual(75);
    expect(folded[0]).toHaveLength(75);
    expect(folded.slice(1).every((l) => l.startsWith(' '))).toBe(true);
    expect(folded.map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(long);
    const euro = 'NOTE:' + '€'.repeat(60) + '😀'.repeat(20);
    const f2 = foldLine(euro).split('\r\n');
    for (const l of f2) expect(octets(l)).toBeLessThanOrEqual(75);
    expect(f2.map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(euro);
  });
  it('una riga di esattamente 75 ottetti non viene piegata', () => {
    expect(foldLine('x'.repeat(75))).toBe('x'.repeat(75));
    expect(foldLine('x'.repeat(76)).split('\r\n')).toHaveLength(2);
    expect(foldLine('')).toBe('');
  });
  it('hash stabile e diverso al variare del testo', () => {
    expect(hashHex('a')).toBe(hashHex('a'));
    expect(hashHex('a')).not.toBe(hashHex('b'));
    expect(hashHex('a')).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('fusi orari', () => {
  it('Roma: UTC+1 d\'inverno, UTC+2 d\'estate', () => {
    expect(zonedToUtcMs(Date.UTC(2026, 0, 15, 10, 0), 'Europe/Rome')).toBe(Date.UTC(2026, 0, 15, 9, 0));
    expect(zonedToUtcMs(Date.UTC(2026, 6, 15, 10, 0), 'Europe/Rome')).toBe(Date.UTC(2026, 6, 15, 8, 0));
  });
  it('New York e Kolkata (mezz\'ora)', () => {
    expect(zonedToUtcMs(Date.UTC(2026, 0, 15, 10, 0), 'America/New_York')).toBe(Date.UTC(2026, 0, 15, 15, 0));
    expect(zonedToUtcMs(Date.UTC(2026, 0, 15, 10, 0), 'Asia/Kolkata')).toBe(Date.UTC(2026, 0, 15, 4, 30));
  });
  it('convalida dei nomi', () => {
    expect(isValidZone('Europe/Rome')).toBe(true);
    expect(isValidZone('UTC')).toBe(true);
    expect(isValidZone('floating')).toBe(true);
    expect(isValidZone('Mars/Olympus')).toBe(false);
    expect(isValidZone('')).toBe(false);
  });
});

describe('evento', () => {
  it('evento semplice: struttura, CRLF finale e durata di un\'ora', () => {
    const r = buildEvent(ev(), NOW);
    expect(r.ok).toBe(true);
    const l = lines(r as { ok: boolean; text: string });
    expect(l[0]).toBe('BEGIN:VCALENDAR');
    expect(l).toContain('VERSION:2.0');
    expect(l).toContain('DTSTAMP:20260102T030405Z');
    expect(l).toContain('DTSTART:20260305T100000');
    expect(l).toContain('DTEND:20260305T110000');
    expect(l).toContain('SUMMARY:Riunione');
    expect((r as { text: string }).text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(l.find((x) => x.startsWith('UID:'))).toMatch(/^UID:[0-9a-f]{16}@tools\.rrstudio\.app$/);
  });
  it('stesso evento, stesso UID', () => {
    const a = (buildEvent(ev(), NOW) as { text: string }).text.match(/UID:(.*)\r/)![1];
    const b = (buildEvent(ev(), NOW + 5000) as { text: string }).text.match(/UID:(.*)\r/)![1];
    expect(a).toBe(b);
  });
  it('titolo, luogo e descrizione con caratteri speciali sono escapati', () => {
    const r = buildEvent(ev({ title: 'A; B, C', location: 'Via \\ Roma', description: 'riga1\nriga2' }), NOW) as { text: string };
    expect(r.text).toContain('SUMMARY:A\\; B\\, C\r\n');
    expect(r.text).toContain('LOCATION:Via \\\\ Roma\r\n');
    expect(r.text).toContain('DESCRIPTION:riga1\\nriga2\r\n');
  });
  it('nessuna riga supera i 75 ottetti', () => {
    const r = buildEvent(ev({ description: 'è'.repeat(500), title: 'T'.repeat(150) }), NOW) as { text: string };
    for (const l of r.text.split('\r\n')) expect(octets(l)).toBeLessThanOrEqual(75);
  });
  it('tutto il giorno: DTEND esclusivo, anche a cavallo di mese e anno', () => {
    const one = (buildEvent(ev({ allDay: true }), NOW) as { text: string }).text;
    expect(one).toContain('DTSTART;VALUE=DATE:20260305');
    expect(one).toContain('DTEND;VALUE=DATE:20260306');
    const multi = (buildEvent(ev({ allDay: true, startDate: '2026-12-30', endDate: '2026-12-31' }), NOW) as { text: string }).text;
    expect(multi).toContain('DTEND;VALUE=DATE:20270101');
    const leap = (buildEvent(ev({ allDay: true, startDate: '2028-02-28', endDate: '2028-02-29' }), NOW) as { text: string }).text;
    expect(leap).toContain('DTEND;VALUE=DATE:20280301');
  });
  it('fuso: convertito in UTC con Z; UTC resta com\'è', () => {
    expect((buildEvent(ev({ zone: 'Europe/Rome', startDate: '2026-07-15' }), NOW) as { text: string }).text).toContain('DTSTART:20260715T080000Z');
    expect((buildEvent(ev({ zone: 'UTC' }), NOW) as { text: string }).text).toContain('DTSTART:20260305T100000Z');
  });
  it('fine esplicita: stesso giorno o giorno dopo, e fine prima dell\'inizio', () => {
    expect((buildEvent(ev({ endTime: '11:30' }), NOW) as { text: string }).text).toContain('DTEND:20260305T113000');
    expect((buildEvent(ev({ endDate: '2026-03-06' }), NOW) as { text: string }).text).toContain('DTEND:20260306T100000');
    const bad = buildEvent(ev({ endTime: '09:00' }), NOW);
    expect(!bad.ok && bad.errors).toContain('endBefore');
    expect(buildEvent(ev({ endTime: '10:00' }), NOW).ok).toBe(false);
    expect(buildEvent(ev({ allDay: true, endDate: '2026-03-04' }), NOW).ok).toBe(false);
  });
  it('promemoria in minuti, ore e giorni', () => {
    const t = (reminder: string) => (buildEvent(ev({ reminder }), NOW) as { text: string }).text;
    expect(t('0')).toContain('TRIGGER:PT0S');
    expect(t('15')).toContain('TRIGGER:-PT15M');
    expect(t('120')).toContain('TRIGGER:-PT2H');
    expect(t('2880')).toContain('TRIGGER:-P2D');
    expect(t('none')).not.toContain('VALARM');
    expect(t('15')).toContain('BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Riunione');
    expect(buildEvent(ev({ reminder: '7' }), NOW).ok).toBe(false);
  });
  it('ripetizione: intervallo, numero di volte, fino a', () => {
    const t = (o: Partial<EventInput>) => (buildEvent(ev(o), NOW) as { text: string }).text;
    expect(t({ freq: 'WEEKLY' })).toContain('RRULE:FREQ=WEEKLY\r\n');
    expect(t({ freq: 'DAILY', interval: '2', repeatEnd: 'count', count: '5' })).toContain('RRULE:FREQ=DAILY;INTERVAL=2;COUNT=5');
    expect(t({ freq: 'MONTHLY', repeatEnd: 'until', until: '2026-12-31' })).toContain('UNTIL=20261231T235959\r\n');
    expect(t({ freq: 'MONTHLY', repeatEnd: 'until', until: '2026-12-31', zone: 'UTC' })).toContain('UNTIL=20261231T235959Z');
    expect(t({ freq: 'YEARLY', allDay: true, repeatEnd: 'until', until: '2030-03-05' })).toContain('UNTIL=20300305\r\n');
  });
  it('errori di ripetizione', () => {
    const e = (o: Partial<EventInput>) => {
      const r = buildEvent(ev(o), NOW);
      return r.ok ? [] : r.errors;
    };
    expect(e({ freq: 'DAILY', interval: '0' })).toContain('interval');
    expect(e({ freq: 'DAILY', interval: '100' })).toContain('interval');
    expect(e({ freq: 'DAILY', interval: '1.5' })).toContain('interval');
    expect(e({ freq: 'DAILY', repeatEnd: 'count', count: '0' })).toContain('count');
    expect(e({ freq: 'DAILY', repeatEnd: 'count', count: '1000' })).toContain('count');
    expect(e({ freq: 'DAILY', repeatEnd: 'until', until: '' })).toContain('until');
    expect(e({ freq: 'DAILY', repeatEnd: 'until', until: '2026-03-04' })).toContain('untilBefore');
    expect(e({ freq: 'none', interval: 'zz', repeatEnd: 'count', count: 'zz' })).toEqual([]);
  });
  it('errori sui campi obbligatori e sui valori', () => {
    const e = (o: Partial<EventInput>) => {
      const r = buildEvent(ev(o), NOW);
      return r.ok ? [] : r.errors;
    };
    expect(e({ title: '  ' })).toContain('title');
    expect(e({ startDate: '' })).toContain('startDate');
    expect(e({ startDate: '2026-02-30' })).toContain('startDate');
    expect(e({ startDate: '1800-01-01' })).toContain('startDate');
    expect(e({ startTime: '24:00' })).toContain('startTime');
    expect(e({ startTime: '', allDay: true })).toEqual([]);
    expect(e({ zone: 'Nowhere/City' })).toContain('zone');
    expect(e({ endTime: '99:99' })).toContain('endTime');
    expect(e({ title: 'x'.repeat(201) })).toContain('tooLong');
  });
});

describe('ripetizione con fuso orario', () => {
  const t = (o: Partial<EventInput>) => (buildEvent(ev({ zone: 'Europe/Rome', freq: 'WEEKLY', ...o }), NOW) as { text: string }).text;
  it('scrive ora locale con TZID e le regole dell\'ora legale', () => {
    const r = t({});
    expect(r).toContain('DTSTART;TZID=Europe/Rome:20260305T100000\r\n');
    expect(r).toContain('DTEND;TZID=Europe/Rome:20260305T110000\r\n');
    expect(r).toContain(
      'BEGIN:VTIMEZONE\r\nTZID:Europe/Rome\r\n' +
        'BEGIN:DAYLIGHT\r\nDTSTART:20250330T020000\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\r\nEND:DAYLIGHT\r\n' +
        'BEGIN:STANDARD\r\nDTSTART:20251026T030000\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n',
    );
    expect(r.indexOf('END:VTIMEZONE')).toBeLessThan(r.indexOf('BEGIN:VEVENT'));
  });
  it('fine della ripetizione in UTC, come vuole la norma con TZID', () => {
    expect(t({ repeatEnd: 'until', until: '2026-07-31' })).toContain('UNTIL=20260731T215959Z');
  });
  it('New York: seconda domenica di marzo e prima di novembre', () => {
    const r = t({ zone: 'America/New_York' });
    expect(r).toContain('BYMONTH=3;BYDAY=2SU');
    expect(r).toContain('BYMONTH=11;BYDAY=1SU');
    expect(r).toContain('TZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400');
  });
  it('fuso senza ora legale: un solo scarto fisso, anche di mezz\'ora', () => {
    const r = t({ zone: 'Asia/Kolkata' });
    expect(r.match(/BEGIN:(STANDARD|DAYLIGHT)/g)).toHaveLength(1);
    expect(r).toContain('TZOFFSETFROM:+0530\r\nTZOFFSETTO:+0530');
  });
  it('senza ripetizione, tutto il giorno, UTC e ora locale restano senza VTIMEZONE', () => {
    for (const o of [{ freq: 'none' }, { allDay: true }, { zone: 'UTC' }, { zone: 'floating' }] as Partial<EventInput>[]) expect(t(o)).not.toContain('TZID');
  });
  it('ogni fuso dell\'elenco produce un blocco valido', () => {
    for (const zone of ZONES.filter((z) => z !== 'floating' && z !== 'UTC')) {
      const r = t({ zone });
      const n = r.match(/BEGIN:(STANDARD|DAYLIGHT)/g)?.length ?? 0;
      expect(n, zone).toBeGreaterThan(0);
      expect(r.match(/TZOFFSETTO:[+-]\d{4}\r\n/g), zone).toHaveLength(n);
    }
  });
});

describe('contatto', () => {
  const text = (o: Partial<ContactInput>) => {
    const r = buildContact(ct(o));
    if (!r.ok) throw new Error('errori: ' + r.errors.join());
    return r.text;
  };
  it('vCard 3.0 minima', () => {
    const t = text({});
    expect(t).toBe('BEGIN:VCARD\r\nVERSION:3.0\r\nN:Rossi;Mario;;;\r\nFN:Mario Rossi\r\nEND:VCARD\r\n');
  });
  it('vCard 4.0: tipi in minuscolo e senza INTERNET', () => {
    const t = text({
      version: '4.0', phones: [{ type: 'cell', value: '+39 333 1234567' }], emails: [{ type: 'work', value: 'mario@example.com' }, { type: 'other', value: 'm@example.org' }],
      street: 'Via Roma 1', city: 'Roma', region: 'RM', postcode: '00100', country: 'Italia',
    });
    expect(t).toContain('VERSION:4.0');
    expect(t).toContain('TEL;TYPE=cell:+39 333 1234567');
    expect(t).toContain('EMAIL;TYPE=work:mario@example.com');
    expect(t).toContain('EMAIL:m@example.org');
    expect(t).toContain('ADR;TYPE=work:;;Via Roma 1;Roma;RM;00100;Italia');
  });
  it('vCard 3.0: tipi in maiuscolo con INTERNET', () => {
    const t = text({ phones: [{ type: 'work', value: '06 1234567' }], emails: [{ type: 'home', value: 'a@b.it' }, { type: 'other', value: 'c@d.it' }], addressType: 'home', city: 'Roma' });
    expect(t).toContain('TEL;TYPE=WORK:06 1234567');
    expect(t).toContain('EMAIL;TYPE=INTERNET,HOME:a@b.it');
    expect(t).toContain('EMAIL;TYPE=INTERNET:c@d.it');
    expect(t).toContain('ADR;TYPE=HOME:;;;Roma;;;');
  });
  it('escape nei campi di testo e piegatura della nota', () => {
    const t = text({ org: 'Rossi, Bianchi; & C.', note: 'riga1\nriga2 ' + 'è'.repeat(100), family: 'O\'Neil' });
    expect(t).toContain('ORG:Rossi\\, Bianchi\\; & C.');
    expect(t).toContain('NOTE:riga1\\nriga2');
    for (const l of t.split('\r\n')) expect(octets(l)).toBeLessThanOrEqual(75);
  });
  it('solo organizzazione: FN dall\'organizzazione, N vuoto', () => {
    const t = text({ given: '', family: '', org: 'Acme' });
    expect(t).toContain('N:;;;;');
    expect(t).toContain('FN:Acme');
  });
  it('sito: schema aggiunto, valori non validi rifiutati', () => {
    expect(text({ url: 'example.com/x?a=1,2' })).toContain('URL:https://example.com/x?a=1,2\r\n');
    expect(normalizeUrl('http://a.it')).toBe('http://a.it');
    expect(normalizeUrl('javascript://x.y')).toBeNull();
    expect(normalizeUrl('a b.it')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
  });
  it('errori: nome, telefono, email, sito, troppe voci', () => {
    const e = (o: Partial<ContactInput>) => {
      const r = buildContact(ct(o));
      return r.ok ? [] : r.errors;
    };
    expect(e({ given: ' ', family: '', org: '' })).toContain('name');
    expect(e({ phones: [{ type: 'cell', value: 'abc' }] })).toContain('phone');
    expect(e({ phones: [{ type: 'cell', value: '   ' }] })).toEqual([]);
    expect(e({ emails: [{ type: 'work', value: 'no-at.it' }] })).toContain('email');
    expect(e({ url: 'not a url' })).toContain('url');
    expect(e({ phones: Array.from({ length: 6 }, () => ({ type: 'cell' as const, value: '123' })) })).toContain('tooMany');
    expect(e({ note: 'x'.repeat(2001) })).toContain('tooLong');
  });
  it('validatori e nome formattato', () => {
    expect(isPhone('+39 (06) 123-456')).toBe(true);
    expect(isPhone('++')).toBe(false);
    expect(isPhone('12a')).toBe(false);
    expect(isEmail('a.b+c@sub.example.com')).toBe(true);
    expect(isEmail('a@b')).toBe(false);
    expect(isEmail('a b@c.it')).toBe(false);
    expect(formattedName({ given: ' Mario ', family: '', org: 'X' })).toBe('Mario');
    expect(formattedName({ given: '', family: '', org: 'X\u0000Y' })).toBe('XY');
  });
});
