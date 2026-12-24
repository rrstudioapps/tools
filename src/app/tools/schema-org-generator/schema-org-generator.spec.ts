// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { FIELDS, SCHEMA_TYPES, buildSchema, isDate, parseHours, safeJson, scriptTag } from './schema-org-generator';

const codes = (r: ReturnType<typeof buildSchema>) => r.errors.map((e) => `${e.field}:${e.code}`);

describe('schema-org-generator', () => {
  it('ogni tipo vuoto dà contesto e tipo, senza oggetti vuoti', () => {
    for (const type of SCHEMA_TYPES) {
      const r = buildSchema(type, {});
      expect(r.data['@context']).toBe('https://schema.org');
      expect(r.data['@type']).toBeDefined();
      expect(JSON.stringify(r.data)).not.toContain('PostalAddress');
      expect(JSON.stringify(r.data)).not.toContain('"Person"');
    }
  });

  it('segnala i campi obbligatori di ogni tipo', () => {
    const missing = Object.fromEntries(SCHEMA_TYPES.map((t) => [t, buildSchema(t, {}).missing]));
    expect(missing).toEqual({
      Article: ['headline'],
      Product: ['name'],
      FAQPage: ['faq'],
      LocalBusiness: ['name', 'street', 'city'],
      Organization: ['name'],
      Event: ['name', 'startDate', 'city'],
      Recipe: ['name', 'image'],
      BreadcrumbList: ['crumbs'],
      JobPosting: ['jobTitle', 'description', 'datePosted', 'orgName', 'city', 'country'],
    });
  });

  it('non ripete le chiavi dei campi dentro un tipo', () => {
    for (const type of SCHEMA_TYPES) {
      const keys = FIELDS[type].map((d) => d.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('protegge </script> e i commenti HTML senza cambiare il significato', () => {
    const data = { a: '</script><!-- & \u2028' };
    const json = safeJson(data);
    expect(json).not.toMatch(/[<>&\u2028]/);
    expect(json).toContain('\\u003c/script\\u003e');
    expect(JSON.parse(json)).toEqual(data);
    const tag = scriptTag(buildSchema('Article', { headline: '</script><script>alert(1)' }).data);
    expect(tag.match(/<\/script>/g)).toHaveLength(1);
    expect(tag.startsWith('<script type="application/ld+json">\n')).toBe(true);
  });

  it('compone un articolo e controlla le date', () => {
    const r = buildSchema('Article', { headline: 'Titolo', articleType: 'BlogPosting', authorName: 'Ada', datePublished: '2026-03-02', dateModified: '2026-03-01' });
    expect(r.data).toMatchObject({ '@type': 'BlogPosting', headline: 'Titolo', author: { '@type': 'Person', name: 'Ada' } });
    expect(codes(r)).toEqual(['dateModified:before']);
    expect(r.data['publisher']).toBeUndefined();
  });

  it('prodotto: serve un prezzo o un voto, con valuta e conteggio', () => {
    expect(codes(buildSchema('Product', { name: 'X' }))).toEqual(['price:offerOrRating']);
    const noCurrency = buildSchema('Product', { name: 'X', price: '19,90' });
    expect(noCurrency.missing).toEqual(['currency']);
    const ok = buildSchema('Product', { name: 'X', price: '19,90', currency: 'eur', availability: 'InStock', ratingValue: '4,5', ratingCount: '12' });
    expect(ok.errors).toEqual([]);
    expect(ok.data['offers']).toEqual({ '@type': 'Offer', price: '19.90', priceCurrency: 'EUR', availability: 'https://schema.org/InStock' });
    expect(ok.data['aggregateRating']).toEqual({ '@type': 'AggregateRating', ratingValue: 4.5, ratingCount: 12 });
    const half = buildSchema('Product', { name: 'X', ratingValue: '6' });
    expect(codes(half)).toEqual(['ratingValue:rating']);
    expect(half.missing).toEqual(['ratingCount']);
  });

  it('FAQ: coppie complete, righe incomplete segnalate', () => {
    const r = buildSchema('FAQPage', {}, [{ a: 'Quanto?', b: 'Dieci' }, { a: 'Solo domanda', b: '' }, { a: '', b: '' }]);
    expect(r.data['mainEntity']).toEqual([{ '@type': 'Question', name: 'Quanto?', acceptedAnswer: { '@type': 'Answer', text: 'Dieci' } }]);
    expect(r.errors).toEqual([{ field: 'faq', code: 'faqPair', line: 2 }]);
    expect(r.missing).toEqual([]);
  });

  it('legge gli orari di apertura', () => {
    expect(parseHours('Mo-Fr 09:00-18:00')).toEqual({
      '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '09:00', closes: '18:00',
    });
    expect(parseHours('sa-mo, we 10:00 - 13:30')?.['dayOfWeek']).toEqual(['Monday', 'Wednesday', 'Saturday', 'Sunday']);
    for (const bad of ['Lu 09:00-18:00', 'Mo 9-18', 'Mo 25:00-26:00', 'Mo-Tu-We 09:00-10:00', '']) expect(parseHours(bad), bad).toBeNull();
  });

  it('attività locale: indirizzo, coordinate e riga di orario errata', () => {
    const r = buildSchema('LocalBusiness', { name: 'Bar', street: 'Via Roma 1', city: 'Pisa', country: 'it', latitude: '43,7', hours: 'Mo 09:00-12:00\n\nboh' });
    expect(r.data['address']).toEqual({ '@type': 'PostalAddress', streetAddress: 'Via Roma 1', addressLocality: 'Pisa', addressCountry: 'IT' });
    expect(r.missing).toEqual(['longitude']);
    expect(r.errors).toEqual([{ field: 'hours', code: 'hours', line: 3 }]);
    expect(r.data['openingHoursSpecification']).toHaveLength(1);
    expect(r.data['geo']).toBeUndefined();
  });

  it('organizzazione: indirizzi e email non validi restano fuori', () => {
    const r = buildSchema('Organization', { name: 'A', email: 'no', sameAs: 'https://x.com/a\nnon-url' });
    expect(codes(r)).toEqual(['email:email', 'sameAs:url']);
    expect(r.data['sameAs']).toEqual(['https://x.com/a']);
  });

  it('evento in presenza, online e misto', () => {
    const base = { name: 'Festa', startDate: '2026-05-01', startTime: '20:00', offset: '+02:00', city: 'Lucca' };
    const r = buildSchema('Event', base);
    expect(r.data).toMatchObject({ startDate: '2026-05-01T20:00+02:00', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode' });
    expect(r.missing).toEqual([]);
    const online = buildSchema('Event', { ...base, attendance: 'online', onlineUrl: 'https://a.it/live' });
    expect(online.data['location']).toEqual({ '@type': 'VirtualLocation', url: 'https://a.it/live' });
    expect(buildSchema('Event', { ...base, attendance: 'mixed' }).missing).toEqual(['onlineUrl']);
    const bad = buildSchema('Event', { ...base, offset: '2', endDate: '2026-05-01', endTime: '19:00' });
    expect(codes(bad)).toEqual(['offset:offset', 'endDate:before']);
    expect(bad.data['startDate']).toBe('2026-05-01T20:00');
  });

  it('ricetta: durate ISO 8601 e passi', () => {
    const r = buildSchema('Recipe', { name: 'Pane', image: 'https://a.it/p.jpg', prepTime: '20', cookTime: '40', ingredients: 'farina\nacqua', instructions: 'Impasta\nCuoci' });
    expect(r.data).toMatchObject({ prepTime: 'PT20M', cookTime: 'PT40M', totalTime: 'PT60M', recipeIngredient: ['farina', 'acqua'] });
    expect(r.data['recipeInstructions']).toEqual([{ '@type': 'HowToStep', text: 'Impasta' }, { '@type': 'HowToStep', text: 'Cuoci' }]);
    expect(codes(buildSchema('Recipe', { prepTime: '1,5' }))).toEqual(['prepTime:minutes']);
  });

  it('briciole di pane: posizioni, indirizzo facoltativo solo per l\'ultima', () => {
    const ok = buildSchema('BreadcrumbList', {}, [], [{ a: 'Home', b: 'https://a.it/' }, { a: '', b: '' }, { a: 'Pane', b: '' }]);
    expect(ok.errors).toEqual([]);
    expect(ok.data['itemListElement']).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://a.it/' },
      { '@type': 'ListItem', position: 2, name: 'Pane' },
    ]);
    const bad = buildSchema('BreadcrumbList', {}, [], [{ a: 'Home', b: '' }, { a: '', b: 'x' }]);
    expect(codes(bad)).toEqual(['crumbs:crumbUrl', 'crumbs:crumbName', 'crumbs:crumbUrl']);
    expect(codes(buildSchema('BreadcrumbList', {}, [], [{ a: 'Home', b: '' }]))).toEqual(['crumbs:crumbCount']);
  });

  it('offerta di lavoro: remoto e stipendio', () => {
    const base = { jobTitle: 'Dev', description: 'Testo', datePosted: '2026-01-10', orgName: 'ACME' };
    const r = buildSchema('JobPosting', { ...base, remote: 'yes', applicantCountry: 'it', salaryMin: '30000', salaryMax: '40000', currency: 'EUR' });
    expect(r.missing).toEqual([]);
    expect(r.data).toMatchObject({ jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: { name: 'IT' } });
    expect(r.data['jobLocation']).toBeUndefined();
    expect(r.data['baseSalary']).toEqual({
      '@type': 'MonetaryAmount', currency: 'EUR', value: { '@type': 'QuantitativeValue', minValue: '30000', maxValue: '40000', unitText: 'YEAR' },
    });
    const bad = buildSchema('JobPosting', { ...base, city: 'Pisa', country: 'IT', salaryMin: '10,5', salaryMax: '10,4', currency: 'EUR', validThrough: '2026-01-01' });
    expect(codes(bad)).toEqual(['validThrough:before', 'salaryMax:salaryRange']);
    expect(bad.data['baseSalary']).toBeUndefined();
  });

  it('controlla le date di calendario', () => {
    expect(isDate('2028-02-29')).toBe(true);
    expect(isDate('2026-02-29')).toBe(false);
    expect(isDate('2026-13-01')).toBe(false);
  });
});
