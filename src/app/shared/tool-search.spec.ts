// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import * as itDict from '../core/i18n/it';
import * as enDict from '../core/i18n/en';
import { TOOLS } from '../tools/tools.registry';
import { ToolSearch, normalizeText, oneTypo, searchTerms, stem, skippedLetter } from './tool-search';
import { QUERIES_EN, QUERIES_IT } from './tool-search.queries';

const mk = (id: string, title: string, description = '', keywords = '') => ({ id, title, description, keywords });
const small = new ToolSearch([
  mk('a', 'Convertitore JSON', 'da e verso CSV'),
  mk('b', 'Formattatore JSON', 'abbellisce'),
  mk('c', 'Generatore di password', 'sicure', 'json no'),
  mk('d', 'Caffè', 'bar'),
]);

function realIndex(mod: object): ToolSearch {
  const d = Object.values(mod).find((v) => !!v && typeof v === 'object' && 'tool.pdf.title' in v) as Record<string, string>;
  return new ToolSearch(
    TOOLS.map((t) => mk(t.id, d[t.titleKey], d[t.descriptionKey], `${t.keywords?.it ?? ''} ${t.keywords?.en ?? ''}`)),
  );
}

describe('parole', () => {
  it('ignora accenti, maiuscole, spazi doppi e parole vuote', () => {
    expect(normalizeText('Caffè ÀÈÌ')).toBe('caffe aei');
    expect(searchTerms('  sha256   Hash ')).toEqual(['sha256', 'hash']);
    expect(searchTerms('come unire i pdf')).toEqual(['unire', 'pdf']);
    expect(searchTerms('   ')).toEqual([]);
    expect(searchTerms('come')).toEqual(['come']);
  });
  it('a parità vince lo strumento che ha la parola come argomento principale', () => {
    const s = new ToolSearch([
      { id: 'pdf', title: 'Proteggi PDF con password', description: '', keywords: 'pdf password' },
      { id: 'pw', title: 'Generatore di password', description: '', keywords: 'password casuale' },
    ]);
    expect(s.search('password')[0]).toBe('pw');
    expect(s.search('pasword')[0]).toBe('pw');
  });

  it('radici', () => {
    expect(stem('comprimere')).toBe(stem('comprimi'));
    expect(stem('immagini')).toBe(stem('immagine'));
    expect(stem('json')).toBe('json');
  });
  it('un refuso solo', () => {
    for (const w of ['pasword', 'passwordd', 'passwrod', 'passward']) expect(oneTypo(w, 'password'), w).toBe(true);
    for (const w of ['password', 'paswor', 'parola']) expect(oneTypo(w, 'password'), w).toBe(false);
  });
});

describe('ToolSearch', () => {
  it('senza ricerca dà tutto nell\'ordine di partenza, con soli segni niente', () => {
    expect(small.search('  ')).toEqual(['a', 'b', 'c', 'd']);
    expect(small.search('???')).toEqual([]);
  });
  it('tutte le parole devono corrispondere', () => {
    expect(small.search('CAFFE')).toEqual(['d']);
    expect(small.search('json csv')).toEqual(['a']);
    expect(small.search('json zzzz')).toEqual([]);
  });
  it('il titolo conta più di parole chiave e descrizione', () => {
    expect(small.search('json')).toEqual(['a', 'b', 'c']);
  });
  it('tollera il refuso solo se la parola non esiste', () => {
    expect(small.search('pasword')).toEqual(['c']);
    const s = new ToolSearch([mk('x', 'Conto alla rovescia'), mk('y', 'Conta parole')]);
    expect(s.search('conto')[0]).toBe('x');
  });
});

describe('suggest: indirizzi sbagliati', () => {
  const idx = realIndex(itDict);
  it.each([
    ['merge-pdf', 'pdf-tools'],
    ['codice-fiscal', 'codice-fiscale'],
    ['tools/json-formater', 'json-formatter'],
    ['strumenti/calcolo-iva.html', 'calcolo-iva'],
  ])('%s → %s', (slug, id) => expect(idx.suggest(slug)).toContain(id));
  it('indirizzo senza senso: nessun suggerimento', () => {
    expect(idx.suggest('xyzzy.php')).toEqual([]);
    expect(idx.suggest('')).toEqual([]);
  });
});

describe('ricerche reali: lo strumento giusto è fra i primi 3', () => {
  const idx = { it: realIndex(itDict), en: realIndex(enDict) };
  it.each(QUERIES_IT.map(([q, id]) => ({ q, id })))('it: $q → $id', ({ q, id }) => {
    expect(idx.it.search(q).slice(0, 3)).toContain(id);
  });
  it.each(QUERIES_EN.map(([q, id]) => ({ q, id })))('en: $q → $id', ({ q, id }) => {
    expect(idx.en.search(q).slice(0, 3)).toContain(id);
  });
  it('una ricerca assurda non trova niente', () => {
    expect(idx.it.search('qwertyuiop')).toEqual([]);
    expect(idx.it.search('meteo')).toEqual([]);
  });
});

describe('parole corte con una lettera saltata', () => {
  it('«jsn» trova json, ma «meteo» non diventa «meter»', () => {
    expect(skippedLetter('jsn', 'json')).toBe(true);
    expect(skippedLetter('meteo', 'meter')).toBe(false);
    expect(new ToolSearch([{ id: 'j', title: 'JSON formatter', description: '', keywords: '' }]).search('jsn')).toEqual(['j']);
  });
});
