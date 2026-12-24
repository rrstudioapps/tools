// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  KINDS, MAX_ENTRIES, anonymize, locate, luhn, parseMap, parseWords, restore, serializeMap, toMap, type Kind, type Options,
} from './text-anonymizer';

const tags: Record<Kind, string> = {
  word: 'PAROLA', url: 'URL', email: 'EMAIL', iban: 'IBAN', cf: 'CF', card: 'CARTA', piva: 'PIVA', ip: 'IP', date: 'DATA', plate: 'TARGA', phone: 'TEL',
};
const run = (text: string, extra: Partial<Options> = {}) => anonymize(text, { kinds: KINDS, words: [], tags, ...extra });

describe('riconoscimento', () => {
  it('email, URL, IP e telefoni, con segnaposto coerenti', () => {
    const r = run('Scrivi a mario@example.com o chiama +39 333 1234567.\nIP 192.168.1.10 e 2001:db8::1, di nuovo mario@example.com: https://example.com/a?x=mario@example.com');
    expect(r.text).toBe('Scrivi a [EMAIL_1] o chiama [TEL_1].\nIP [IP_1] e [IP_2], di nuovo [EMAIL_1]: [URL_1]');
    expect(r.entries.map((e) => [e.placeholder, e.count])).toEqual([['[EMAIL_1]', 2], ['[TEL_1]', 1], ['[IP_1]', 1], ['[IP_2]', 1], ['[URL_1]', 1]]);
  });
  it('IBAN (esempio del registro SWIFT), codice fiscale e P.IVA con carattere di controllo', () => {
    expect(run('IBAN IT60 X054 2811 1010 0000 0123 456 ok').text).toBe('IBAN [IBAN_1] ok');
    expect(run('CF RSSMRA85T10A562S.').text).toBe('CF [CF_1].');
    expect(run('CF RSSMRA85T10A562T.', { kinds: ['cf'] }).entries).toEqual([]);
    expect(run('P.IVA IT12345678903', { kinds: ['piva'] }).text).toBe('P.IVA [PIVA_1]');
    expect(run('codice 12345678901', { kinds: ['piva'] }).entries).toEqual([]);
  });
  it('carte di prova pubblicate, con controllo di Luhn', () => {
    expect(luhn('4111111111111111')).toBe(true);
    expect(luhn('4111111111111112')).toBe(false);
    expect(run('4111 1111 1111 1111, 5555-5555-5555-4444 e 378282246310005').text).toBe('[CARTA_1], [CARTA_2] e [CARTA_3]');
    expect(run('4111 1111 1111 1111 12/03/2027').text).toBe('[CARTA_1] [DATA_1]');
    expect(run('ordine 4111111111111112', { kinds: ['card'] }).entries).toEqual([]);
    expect(run('0000000000000000', { kinds: ['card'] }).entries).toEqual([]);
  });
  it('date in più formati', () => {
    const r = run('il 03/05/2024, 2024-05-03, 3/5/24, 3 maggio 2024, May 3rd, 2024', { kinds: ['date'] });
    expect(r.text).toBe('il [DATA_1], [DATA_2], [DATA_3], [DATA_4], [DATA_5]');
    expect(run('versione 1.2.3 e 31/13/24', { kinds: ['date'] }).entries).toEqual([]);
  });
  it('targhe italiane', () => {
    expect(run('auto AB123CD e moto CD 12345', { kinds: ['plate'] }).text).toBe('auto [TARGA_1] e moto [TARGA_2]');
    expect(run('AI123CD ab123cd XAB123CD', { kinds: ['plate'] }).entries).toEqual([]);
  });
  it('parole scelte: intere, senza badare alle maiuscole', () => {
    const r = run('Mario Rossi e MARIO  ROSSI, non Mariolino.', { words: parseWords('mario rossi, Mario\n\n') });
    expect(r.text).toBe('[PAROLA_1] e [PAROLA_2], non Mariolino.');
    expect(run('a.b+c', { words: ['a.b+c'] }).text).toBe('[PAROLA_1]');
  });
  it('non taglia a metà parole e numeri', () => {
    expect(locate('11.2.3.4 1.2.3.4', ['1.2.3.4'])).toEqual([{ start: 9, end: 16 }]);
  });
  it('un nome dentro una email non la spezza', () => {
    expect(run('Mario: mario@example.com', { words: ['mario'] }).text).toBe('[PAROLA_1]: [EMAIL_1]');
  });
  it('tipi spenti e valori da tenere', () => {
    const r = run('a@b.it c@d.it 10.0.0.1', { kinds: ['email'], keep: new Set(['a@b.it']) });
    expect(r.text).toBe('a@b.it [EMAIL_2] 10.0.0.1');
    expect(r.entries[0].kept).toBe(true);
    expect([...toMap(r.entries)]).toEqual([['[EMAIL_2]', 'c@d.it']]);
  });
  it('non riusa un segnaposto già presente e si ferma oltre il limite', () => {
    expect(run('[EMAIL_1] a@b.it').text).toBe('[EMAIL_1] [EMAIL_2]');
    const many = Array.from({ length: MAX_ENTRIES + 1 }, (_, i) => `u${i}@x.it`).join(' ');
    expect(run(many, { kinds: ['email'] }).tooMany).toBe(true);
    expect(run('').text).toBe('');
  });
});

describe('mappa e ripristino', () => {
  it('andata e ritorno', () => {
    const text = 'Anna: anna@example.org, IBAN IT60X0542811101000000123456, il 1/2/2024.';
    const r = run(text, { words: ['Anna'] });
    const map = parseMap(serializeMap(toMap(r.entries)));
    expect(map).not.toBeNull();
    const back = restore(r.text, map!);
    expect(back.text).toBe(text);
    expect(back.unknown).toEqual([]);
  });
  it('segnaposto sconosciuti e caratteri speciali nel valore', () => {
    const back = restore('[EMAIL_1] [EMAIL_9]', new Map([['[EMAIL_1]', '$& $1']]));
    expect(back).toEqual({ text: '$& $1 [EMAIL_9]', replaced: 1, unknown: ['[EMAIL_9]'] });
  });
  it('rifiuta file che non sono mappe', () => {
    expect(parseMap('no')).toBeNull();
    expect(parseMap('null')).toBeNull();
    expect(parseMap('{"tool":"altro","version":1,"entries":{}}')).toBeNull();
    expect(parseMap('{"tool":"rrstudio-text-anonymizer","version":1,"entries":{"ciao":"x"}}')).toBeNull();
    expect(parseMap('{"tool":"rrstudio-text-anonymizer","version":1,"entries":{"[A_1]":2}}')).toBeNull();
  });
});
