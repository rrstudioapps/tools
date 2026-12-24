// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_ENTRIES, absoluteUrl, checkCode, checkSitemap, htmlTags, linkHeader, parseEntries, sitemapXml } from './hreflang-generator';

const codes = (text: string): string[] => parseEntries(text).issues.map((i) => i.code);
const sample = 'it https://example.com/it/\nen-GB https://example.com/uk/\nx-default https://example.com/';

describe('checkCode', () => {
  it('normalizza lingua, scrittura e regione (esempi della guida di Google)', () => {
    for (const [raw, out] of [['de', 'de'], ['DE-es', 'de-ES'], ['zh-hant', 'zh-Hant'], ['zh-hans-us', 'zh-Hans-US'], ['X-Default', 'x-default']]) {
      expect(checkCode(raw)).toMatchObject({ ok: true, code: out });
    }
  });
  it('rifiuta regione da sola, UK, codici a tre lettere e aree numeriche', () => {
    expect(checkCode('us')).toMatchObject({ ok: false, reason: 'lang' });
    expect(checkCode('en-UK')).toMatchObject({ ok: false, reason: 'region', suggest: 'en-GB' });
    expect(checkCode('es-419')).toMatchObject({ ok: false, reason: 'format' });
    expect(checkCode('eng')).toMatchObject({ ok: false, reason: 'format' });
    expect(checkCode('zh-Abcd')).toMatchObject({ ok: false, reason: 'script' });
    expect(checkCode('en-EU')).toMatchObject({ ok: false, reason: 'region' });
  });
});

describe('absoluteUrl', () => {
  it('accetta solo http e https assoluti', () => {
    expect(absoluteUrl('https://example.com')).toBe('https://example.com/');
    for (const bad of ['/it/', 'example.com', '//example.com', 'ftp://example.com', 'javascript:alert(1)', 'https://', 'https:///x']) expect(absoluteUrl(bad)).toBeNull();
  });
});

describe('parseEntries', () => {
  it('legge separatori diversi e salta commenti e righe vuote', () => {
    const p = parseEntries('# pagine\n\nit,https://a.it/\nen; https://a.it/en\nfr\thttps://a.it/fr');
    expect(p.entries.map((e) => e.code)).toEqual(['it', 'en', 'fr']);
  });
  it('segnala righe errate, doppioni e conflitti', () => {
    expect(codes('it')).toContain('line');
    expect(codes('it /relativo')).toContain('url');
    expect(codes('it https://a.it/\nit https://a.it/')).toContain('dup');
    const c = parseEntries('it https://a.it/\nIT https://a.it/2');
    expect(c.issues.map((i) => i.code)).toContain('conflict');
    expect(c.entries).toHaveLength(1);
    expect(codes('en_US https://a.it/')).toContain('underscore');
    expect(codes('en-UK https://a.it/')).toContain('regionHint');
  });
  it('controlla x-default, lingua generica, http, frammenti e URL ripetuti', () => {
    const c = codes('en-GB http://a.it/#x\nen-US http://a.it/#x');
    for (const code of ['noXDefault', 'noGeneric', 'sameUrl', 'http', 'fragment']) expect(c).toContain(code);
    expect(codes('it https://a.it/')).toContain('alone');
    expect(codes(sample)).not.toContain('noXDefault');
  });
  it('limita il numero di voci', () => {
    const langs = ['it', 'en', 'fr', 'de', 'es'];
    const regions = ['IT', 'US', 'FR', 'DE', 'ES', 'CH', 'AT', 'BE', 'CA', 'GB', 'IE', 'PT', 'NL', 'SE', 'NO', 'DK', 'FI', 'PL', 'CZ', 'SK', 'HU'];
    const text = Array.from({ length: MAX_ENTRIES + 1 }, (_, i) => `${langs[i % 5]}-${regions[Math.floor(i / 5)]} https://a.it/${i}`).join('\n');
    const p = parseEntries(text);
    expect(p.entries).toHaveLength(MAX_ENTRIES);
    expect(p.issues.map((i) => i.code)).toContain('tooMany');
  });
});

describe('output', () => {
  const { entries } = parseEntries('it https://a.it/?a=1&b="2"\nen https://a.it/en');
  it('HTML, header e sitemap con escape', () => {
    expect(htmlTags(entries).split('\n')[0]).toBe('<link rel="alternate" hreflang="it" href="https://a.it/?a=1&amp;b=%222%22" />');
    expect(linkHeader(entries)).toBe('Link: <https://a.it/?a=1&b=%222%22>; rel="alternate"; hreflang="it", <https://a.it/en>; rel="alternate"; hreflang="en"');
    const xml = sitemapXml(entries);
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(xml.match(/<xhtml:link/g)).toHaveLength(4);
    expect(xml).toContain('<loc>https://a.it/?a=1&amp;b=%222%22</loc>');
  });
  it('vuoto senza voci', () => {
    expect([htmlTags([]), linkHeader([]), sitemapXml([])]).toEqual(['', '', '']);
  });
});

describe('checkSitemap', () => {
  const link = (l: string, h: string) => `<xhtml:link rel="alternate" hreflang="${l}" href="${h}"/>`;
  const url = (loc: string, ...l: string[]) => `<url><loc>${loc}</loc>${l.join('')}</url>`;
  const wrap = (...u: string[]) => `<urlset>${u.join('')}</urlset>`;
  const it_ = link('it', 'https://a.it/');
  const en = link('en', 'https://a.it/en');
  const found = (xml: string) => checkSitemap(xml).issues.map((i) => i.code);

  it('accetta la sitemap generata da sé', () => {
    const r = checkSitemap(sitemapXml(parseEntries(sample).entries));
    expect(r).toMatchObject({ pages: 3, links: 9 });
    expect(r.issues).toEqual([]);
  });
  it('trova autoriferimento e ritorno mancanti', () => {
    const c = found(wrap(url('https://a.it/', it_, en), url('https://a.it/en', en)));
    expect(c).toContain('smNoReturn');
    expect(found(wrap(url('https://a.it/', en), url('https://a.it/en', en, it_)))).toContain('smNoSelf');
  });
  it('segnala codici incoerenti, pagine esterne, senza alternative e codici errati', () => {
    expect(found(wrap(url('https://a.it/', it_, link('fr', 'https://a.it/en')), url('https://a.it/en', en, it_)))).toContain('smMismatch');
    expect(found(wrap(url('https://a.it/', it_, en)))).toContain('smExternal');
    expect(found(wrap(url('https://a.it/')))).toContain('smNoAlt');
    expect(found(wrap(url('https://a.it/', link('en-UK', 'https://a.it/'))))).toContain('smCode');
    expect(found(wrap(url('/relativo')))).toContain('smLoc');
  });
  it('ignora i commenti, decodifica le entità e rifiuta testo senza pagine', () => {
    const x = wrap('<!-- <url><loc>https://no.it/</loc></url> -->', url('https://a.it/?a=1&amp;b=2', link('it', 'https://a.it/?a=1&#38;b=2')));
    expect(checkSitemap(x).pages).toBe(1);
    expect(found(x)).not.toContain('smNoSelf');
    expect(found('ciao')).toEqual(['smEmpty']);
    expect(found('x'.repeat(500_001))).toEqual(['smTooLong']);
  });
});
