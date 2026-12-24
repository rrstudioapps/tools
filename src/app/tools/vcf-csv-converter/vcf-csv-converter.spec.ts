// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  autoMap, contactsFromRows, emptyContact, looksLikeVcard, mergeDuplicates, normalizeDate, parseVcards, splitValue, toCsvRows, toVcard,
  type Contact,
} from './vcf-csv-converter';

const enc = (s: string) => new TextEncoder().encode(s);
const card = (...lines: string[]) => ['BEGIN:VCARD', ...lines, 'END:VCARD', ''].join('\r\n');
const one = (...lines: string[]) => parseVcards(enc(card(...lines))).contacts[0];
const person = (patch: Partial<Contact>): Contact => ({ ...emptyContact(), ...patch });

describe('lettura vCard', () => {
  it('legge l’esempio della sezione 8 di RFC 6350', () => {
    const c = one(
      'VERSION:4.0',
      'FN:Simon Perreault',
      'N:Perreault;Simon;;;ing. jr,M.Sc.',
      'BDAY:--0203',
      'ORG;TYPE=work:Viagenie',
      'ADR;TYPE=work:;Suite D2-630;2875 Laurier;',
      ' Quebec;QC;G1V 2M2;Canada',
      'TEL;VALUE=uri;TYPE="work,voice";PREF=1:tel:+1-418-656-9254;ext=102',
      'TEL;VALUE=uri;TYPE="work,cell,voice,video,text":tel:+1-418-262-6501',
      'EMAIL;TYPE=work:simon.perreault@viagenie.ca',
      'URL;TYPE=home:http://nomis80.org',
    );
    expect([c.fn, c.family, c.given, c.suffix, c.org, c.birthday]).toEqual(['Simon Perreault', 'Perreault', 'Simon', 'ing. jr, M.Sc.', 'Viagenie', '--02-03']);
    expect(c.addresses).toEqual([
      { type: 'work', pobox: '', ext: 'Suite D2-630', street: '2875 Laurier', city: 'Quebec', region: 'QC', postcode: 'G1V 2M2', country: 'Canada' },
    ]);
    expect(c.phones).toEqual([
      { type: 'work', value: '+1-418-656-9254 ext. 102' },
      { type: 'cell', value: '+1-418-262-6501' },
    ]);
    expect(c.emails).toEqual([{ type: 'work', value: 'simon.perreault@viagenie.ca' }]);
    expect(c.urls).toEqual(['http://nomis80.org']);
  });
  it('legge la 2.1 con quoted-printable, charset e tipi senza nome', () => {
    const c = one(
      'VERSION:2.1',
      'N;CHARSET=ISO-8859-1;ENCODING=QUOTED-PRINTABLE:Bianch=EC;Jos=E8',
      'TEL;HOME;VOICE:06 1234567',
      'NOTE;QUOTED-PRINTABLE:P.O. Box 456=0D=0A=',
      '123 Main',
      'PHOTO;ENCODING=BASE64;JPEG:AAAA',
      ' BBBB',
      '',
    );
    expect([c.family, c.given, c.note]).toEqual(['Bianchì', 'Josè', 'P.O. Box 456\n123 Main']);
    expect(c.phones).toEqual([{ type: 'home', value: '06 1234567' }]);
  });
  it('scioglie gli escape e usa le etichette Apple', () => {
    const c = one('VERSION:3.0', 'FN:Rossi\\, Mario', 'ORG:A\\;B;Vendite', 'NOTE:riga 1\\nriga 2 \\\\ fine', 'item1.TEL:333', 'item1.X-ABLabel:_$!<Mobile>!$_');
    expect([c.fn, c.org, c.department, c.note]).toEqual(['Rossi, Mario', 'A;B', 'Vendite', 'riga 1\nriga 2 \\ fine']);
    expect(c.phones[0].type).toBe('cell');
    expect(splitValue('a\\;b;c', ';')).toEqual(['a;b', 'c']);
  });
  it('salta schede vuote e annidate e conta le foto', () => {
    const r = parseVcards(enc(card('VERSION:3.0') + card('VERSION:2.1', 'FN:X', 'AGENT:', 'BEGIN:VCARD', 'FN:Segretaria', 'END:VCARD', 'PHOTO:http://x')));
    expect(r.contacts.map((c) => c.fn)).toEqual(['X']);
    expect(r.photos).toBe(1);
  });
  it('riconosce vCard, anche in UTF-16', () => {
    expect(looksLikeVcard(enc('\ufeffBEGIN:VCARD\n'))).toBe(true);
    expect(looksLikeVcard(enc('Nome,Cognome\n'))).toBe(false);
    const utf16 = new Uint8Array(Buffer.from('\ufeff' + card('FN:Zoë'), 'utf16le'));
    expect(parseVcards(utf16).contacts[0].fn).toBe('Zoë');
  });
});

describe('date', () => {
  it('normalizza i formati comuni e lascia il resto', () => {
    expect(normalizeDate('19850412')).toBe('1985-04-12');
    expect(normalizeDate('1604-04-12')).toBe('--04-12');
    expect(normalizeDate('03/04/1990')).toBe('1990-04-03');
    expect(normalizeDate('03/04/1990', true)).toBe('1990-03-04');
    expect(normalizeDate('12/25/1990')).toBe('1990-12-25');
    expect(normalizeDate('31/02/1990')).toBe('31/02/1990');
    expect(normalizeDate('primavera')).toBe('primavera');
  });
});

const full = person({
  given: 'Mario', family: 'Rossi', org: 'Rossi; Figli', note: 'a\nb', birthday: '1980-01-02', categories: 'amici, lavoro',
  phones: [{ type: 'cell', value: '+39 333 1234567' }],
  emails: [{ type: 'work', value: 'mario@example.com' }],
  addresses: [{ type: 'home', street: 'Via Roma, 1', city: 'Roma', region: 'RM', postcode: '00100', country: 'Italia', pobox: '', ext: '' }],
  urls: ['https://example.com'],
});

describe('andata e ritorno', () => {
  for (const version of ['3.0', '4.0'] as const) {
    it(`vCard ${version}`, () => {
      const text = toVcard([full], version);
      expect(text).toContain('ORG:Rossi\\; Figli\r\n');
      expect(text).toContain(version === '4.0' ? 'BDAY:19800102' : 'BDAY:1980-01-02');
      expect(parseVcards(enc(text)).contacts[0]).toEqual({ ...full, fn: 'Mario Rossi' });
    });
  }
  for (const style of ['google', 'outlook'] as const) {
    it(`CSV ${style}`, () => {
      const { rows, lost } = toCsvRows([full], style, true);
      expect(lost).toBe(0);
      const back = contactsFromRows(rows.slice(1), autoMap(rows[0])).contacts[0];
      // Outlook non ha il tipo per le email
      expect(back).toEqual(style === 'google' ? full : { ...full, emails: [{ type: 'other', value: 'mario@example.com' }] });
    });
  }
  it('non lascia inserire proprietà con un a capo', () => {
    const text = toVcard([person({ fn: 'x', emails: [{ type: 'other', value: 'a@b.it\r\nTEL:1' }] })], '3.0');
    expect(text).toContain('EMAIL:a@b.it TEL:1');
  });
  it('protegge dalle formule ma non i numeri di telefono', () => {
    const { rows } = toCsvRows([person({ fn: '=1+1', phones: [{ type: 'cell', value: '+39 333' }] })], 'google', true);
    expect(rows[1]).toContain("'=1+1");
    expect(rows[1]).toContain('+39 333');
  });
  it('non perde il nome completo né il compleanno senza anno', () => {
    const { rows } = toCsvRows([person({ fn: 'Ada', org: 'ACME', birthday: '--04-12' })], 'google', true);
    const back = contactsFromRows(rows.slice(1), autoMap(rows[0])).contacts[0];
    expect([back.given, back.org, back.birthday]).toEqual(['Ada', 'ACME', '--04-12']);
    expect(rows[1]).toContain('--04-12');
  });
  it('segnala ciò che Outlook non può contenere', () => {
    const many = person({ fn: 'x', emails: [1, 2, 3, 4].map((i) => ({ type: 'other' as const, value: `${i}@x.it` })) });
    expect(toCsvRows([many], 'outlook', false).lost).toBe(1);
  });
});

describe('abbinamento colonne', () => {
  it('riconosce Google (vecchio e nuovo), Outlook e italiano', () => {
    const g = autoMap(['Given Name', 'Phone 1 - Type', 'Phone 1 - Value']);
    expect(g.map((m) => m.target)).toEqual(['given', '', 'phone.auto']);
    const c = contactsFromRows([['Ada', 'Mobile', '1 ::: 2']], g).contacts[0];
    expect(c.phones).toEqual([{ type: 'cell', value: '1' }, { type: 'cell', value: '2' }]);
    expect(autoMap(['Title', 'E-mail Address'])[0].target).toBe('prefix');
    expect(autoMap(['Title'])[0].target).toBe('title');
    expect(autoMap(['Nome', 'Cognome', 'Telefono cellulare', 'constructor']).map((m) => m.target)).toEqual(['given', 'family', 'phone.cell', '']);
  });
  it('salta le righe vuote', () => {
    expect(contactsFromRows([['', '']], autoMap(['Nome', 'Cognome'])).contacts).toEqual([]);
  });
});

describe('doppioni', () => {
  const tel = (value: string) => ({ phones: [{ type: 'cell' as const, value }] });
  it('unisce chi ha recapito e nome compatibili', () => {
    const r = mergeDuplicates([
      person({ fn: 'Mario Rossi', ...tel('+39 333 1234567') }),
      person({ fn: 'rossi mario', ...tel('333 123 4567'), emails: [{ type: 'home', value: 'm@x.it' }] }),
      person({ emails: [{ type: 'other', value: 'M@X.it' }], org: 'ACME' }),
      person({ fn: 'Mario Rossi' }),
    ]);
    expect(r.removed).toBe(3);
    expect(r.contacts[0].phones).toHaveLength(1);
    expect(r.contacts[0].emails).toHaveLength(1);
    expect(r.contacts[0].org).toBe('ACME');
  });
  it('tiene separati omonimi e familiari con lo stesso numero', () => {
    const r = mergeDuplicates([
      person({ fn: 'Mario Rossi', ...tel('3331111111') }),
      person({ fn: 'Mario Rossi', ...tel('3332222222') }),
      person({ fn: 'Anna Rossi', ...tel('3331111111') }),
    ]);
    expect(r.removed).toBe(0);
  });
});
