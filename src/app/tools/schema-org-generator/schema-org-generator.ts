// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Generazione di dati strutturati schema.org in JSON-LD: logica pura, senza Angular. */

export const SCHEMA_TYPES = [
  'Article', 'Product', 'FAQPage', 'LocalBusiness', 'Organization', 'Event', 'Recipe', 'BreadcrumbList', 'JobPosting',
] as const;
export type SchemaType = (typeof SCHEMA_TYPES)[number];

export type FieldKind = 'text' | 'textarea' | 'url' | 'date' | 'time' | 'number' | 'select' | 'lines';

export interface FieldDef {
  key: string;
  kind: FieldKind;
  /** Sempre obbligatorio per questo tipo (gli obblighi condizionati li segnala `buildSchema`). */
  required?: boolean;
  /** Valori di un elenco a scelta; il primo è quello predefinito (vuoto = non indicato). */
  options?: readonly string[];
  hint?: boolean;
}

const f = (key: string, kind: FieldKind = 'text', extra: Partial<FieldDef> = {}): FieldDef => ({ key, kind, ...extra });
const req = { required: true };

const ADDRESS = [f('street'), f('city'), f('postalCode'), f('region'), f('country', 'text', { hint: true })];
const RATING = [f('ratingValue', 'number', { hint: true }), f('ratingCount', 'number')];
const PRICE = [f('price', 'number'), f('currency', 'text', { hint: true })];

export const FIELDS: Record<SchemaType, readonly FieldDef[]> = {
  Article: [
    f('headline', 'text', req), f('articleType', 'select', { options: ['Article', 'NewsArticle', 'BlogPosting'] }), f('description', 'textarea'),
    f('image', 'url'), f('datePublished', 'date'), f('dateModified', 'date'), f('authorName'), f('authorUrl', 'url'), f('publisherName'), f('logo', 'url'), f('url', 'url'),
  ],
  Product: [
    f('name', 'text', req), f('description', 'textarea'), f('image', 'url'), f('brand'), f('sku'), ...PRICE,
    f('availability', 'select', { options: ['', 'InStock', 'OutOfStock', 'PreOrder'] }), f('url', 'url'), ...RATING,
  ],
  FAQPage: [],
  LocalBusiness: [
    f('businessType', 'select', { options: ['LocalBusiness', 'Restaurant', 'Store', 'ProfessionalService', 'Dentist', 'HairSalon', 'Hotel', 'AutoRepair'] }),
    f('name', 'text', req), { ...ADDRESS[0], required: true }, { ...ADDRESS[1], required: true }, ...ADDRESS.slice(2),
    f('telephone'), f('url', 'url'), f('image', 'url'), f('priceRange', 'text', { hint: true }), f('latitude', 'number'), f('longitude', 'number'),
    f('hours', 'lines', { hint: true }),
  ],
  Organization: [
    f('name', 'text', req), f('url', 'url'), f('logo', 'url'), f('description', 'textarea'), f('email'), f('telephone'), f('sameAs', 'lines', { hint: true }),
  ],
  Event: [
    f('name', 'text', req), f('startDate', 'date', req), f('startTime', 'time'), f('endDate', 'date'), f('endTime', 'time'), f('offset', 'text', { hint: true }),
    f('attendance', 'select', { options: ['offline', 'online', 'mixed'] }), f('venue'), ...ADDRESS, f('onlineUrl', 'url'),
    f('eventStatus', 'select', { options: ['', 'EventScheduled', 'EventCancelled', 'EventPostponed', 'EventRescheduled', 'EventMovedOnline'] }),
    f('description', 'textarea'), f('image', 'url'), f('organizer'), ...PRICE, f('url', 'url'),
  ],
  Recipe: [
    f('name', 'text', req), f('image', 'url', req), f('description', 'textarea'), f('authorName'), f('datePublished', 'date'), f('prepTime', 'number'), f('cookTime', 'number'),
    f('yield'), f('category'), f('cuisine'), f('calories', 'number'), f('ingredients', 'lines', { hint: true }), f('instructions', 'lines', { hint: true }), f('keywords'), ...RATING,
  ],
  BreadcrumbList: [],
  JobPosting: [
    f('jobTitle', 'text', req), f('description', 'textarea', req), f('datePosted', 'date', req), f('validThrough', 'date'),
    f('employmentType', 'select', { options: ['', 'FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'TEMPORARY', 'INTERN'] }),
    f('orgName', 'text', req), f('orgUrl', 'url'), f('logo', 'url'), f('remote', 'select', { options: ['no', 'yes'] }), f('applicantCountry', 'text', { hint: true }), ...ADDRESS,
    f('salaryMin', 'number'), f('salaryMax', 'number'), f('currency', 'text', { hint: true }), f('salaryUnit', 'select', { options: ['YEAR', 'MONTH', 'WEEK', 'DAY', 'HOUR'] }),
  ],
};

/** Coppia di campi ripetibile: domanda/risposta oppure nome/indirizzo. */
export interface Pair {
  a: string;
  b: string;
}

export type ErrorCode =
  | 'url' | 'date' | 'time' | 'offset' | 'price' | 'currency' | 'rating' | 'count' | 'minutes' | 'number' | 'latitude' | 'longitude'
  | 'hours' | 'country' | 'email' | 'before' | 'salaryRange' | 'offerOrRating' | 'faqPair' | 'crumbName' | 'crumbUrl' | 'crumbCount';

export interface FieldError {
  field: string;
  code: ErrorCode;
  /** Riga (da 1) per gli elenchi. */
  line?: number;
}

export interface SchemaResult {
  data: Record<string, unknown>;
  /** Chiavi dei campi obbligatori non compilati. */
  missing: string[];
  errors: FieldError[];
}

type Json = Record<string, unknown>;

/** Toglie valori vuoti e oggetti rimasti con il solo `@type`. */
function prune(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(prune).filter((v) => v !== undefined);
    return items.length ? items : undefined;
  }
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value).map(([k, v]) => [k, prune(v)] as const).filter(([, v]) => v !== undefined);
    return entries.some(([k]) => k !== '@type') ? Object.fromEntries(entries) : undefined;
  }
  return value === '' ? undefined : value;
}

export function isDate(text: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function isUrl(text: string): boolean {
  if (!/^https?:\/\/[^\s]+$/i.test(text)) return false;
  try {
    new URL(text);
    return true;
  } catch {
    return false;
  }
}

/** Righe non vuote, con il numero di riga originale. */
export function lines(text: string): { text: string; line: number }[] {
  return text.split(/\r?\n/).map((t, i) => ({ text: t.trim(), line: i + 1 })).filter((l) => l.text !== '');
}

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** «Mo-Fr 09:00-18:00» o «Sa,Su 10:00-13:00» → OpeningHoursSpecification; null se la riga non è valida. */
export function parseHours(line: string): Json | null {
  const m = /^([A-Za-z,\- ]+?)\s+([01]\d|2[0-3]):([0-5]\d)\s*-\s*([01]\d|2[0-3]):([0-5]\d)$/.exec(line.trim());
  if (!m) return null;
  const days = new Set<number>();
  for (const part of m[1].split(',')) {
    const [from, to = from, extra] = part.split('-').map((d) => DAYS.findIndex((x) => x.toLowerCase() === d.trim().toLowerCase()));
    if (from < 0 || to < 0 || extra !== undefined) return null;
    // l'intervallo può scavalcare la domenica (es. Sa-Mo)
    for (let d = from; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === to) break;
    }
  }
  return {
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: [...days].sort((x, y) => x - y).map((d) => DAY_NAMES[d]),
    opens: `${m[2]}:${m[3]}`,
    closes: `${m[4]}:${m[5]}`,
  };
}

/** Lettura validata dei campi: un valore non valido viene segnalato e lasciato fuori. */
class Reader {
  readonly errors: FieldError[] = [];
  readonly missing: string[] = [];

  constructor(
    private readonly values: Readonly<Record<string, string>>,
    private readonly fields: readonly FieldDef[],
  ) {
    for (const d of fields) if (d.required) this.need(d.key);
  }

  text(key: string): string {
    return (this.values[key] ?? '').trim();
  }

  need(key: string): void {
    if (!this.text(key) && !this.missing.includes(key)) this.missing.push(key);
  }

  fail(field: string, code: ErrorCode, line?: number): undefined {
    this.errors.push(line === undefined ? { field, code } : { field, code, line });
    return undefined;
  }

  private checked(key: string, code: ErrorCode, ok: (t: string) => boolean): string | undefined {
    const t = this.text(key);
    if (!t) return undefined;
    return ok(t) ? t : this.fail(key, code);
  }

  url(key: string) {
    return this.checked(key, 'url', isUrl);
  }
  date(key: string) {
    return this.checked(key, 'date', isDate);
  }
  time(key: string) {
    return this.checked(key, 'time', (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t));
  }
  email(key: string) {
    return this.checked(key, 'email', (t) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t));
  }
  currency(key: string) {
    return this.checked(key, 'currency', (t) => /^[A-Za-z]{3}$/.test(t))?.toUpperCase();
  }
  country(key: string) {
    return this.checked(key, 'country', (t) => /^[A-Za-z]{2}$/.test(t))?.toUpperCase();
  }

  /** Importo come testo con il punto decimale: nessun passaggio dalla virgola mobile. */
  price(key: string): string | undefined {
    return this.checked(key, 'price', (t) => /^\d{1,12}([.,]\d{1,2})?$/.test(t))?.replace(',', '.');
  }

  /** Numero decimale in un intervallo (virgola o punto). */
  decimal(key: string, code: ErrorCode, min: number, max: number): number | undefined {
    const t = this.text(key).replace(',', '.');
    if (!t) return undefined;
    const n = /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
    return n >= min && n <= max ? n : this.fail(key, code);
  }

  integer(key: string, code: ErrorCode, min: number): number | undefined {
    const t = this.text(key);
    if (!t) return undefined;
    return /^\d{1,9}$/.test(t) && Number(t) >= min ? Number(t) : this.fail(key, code);
  }

  option(key: string): string {
    const options = this.fields.find((d) => d.key === key)?.options ?? [''];
    const t = this.text(key);
    return options.includes(t) ? t : options[0];
  }

  address(): Json {
    return {
      '@type': 'PostalAddress',
      streetAddress: this.text('street'),
      addressLocality: this.text('city'),
      postalCode: this.text('postalCode'),
      addressRegion: this.text('region'),
      addressCountry: this.country('country'),
    };
  }

  /** Voto medio: valore e numero di recensioni vanno insieme. */
  rating(): Json | undefined {
    const value = this.decimal('ratingValue', 'rating', 1, 5);
    const count = this.integer('ratingCount', 'count', 1);
    if (this.text('ratingValue')) this.need('ratingCount');
    if (this.text('ratingCount')) this.need('ratingValue');
    return value !== undefined && count !== undefined ? { '@type': 'AggregateRating', ratingValue: value, ratingCount: count } : undefined;
  }
}

const schemaUrl = (value: string) => (value ? `https://schema.org/${value}` : '');
const minutes = (n: number | undefined) => (n === undefined ? undefined : `PT${n}M`);

type Builder = (r: Reader, faq: readonly Pair[], crumbs: readonly Pair[]) => Json;

const BUILDERS: Record<SchemaType, Builder> = {
  Article: (r) => {
    const published = r.date('datePublished');
    const modified = r.date('dateModified');
    if (published && modified && modified < published) r.fail('dateModified', 'before');
    return {
      '@type': r.option('articleType'),
      headline: r.text('headline'),
      description: r.text('description'),
      image: r.url('image'),
      datePublished: published,
      dateModified: modified,
      author: { '@type': 'Person', name: r.text('authorName'), url: r.url('authorUrl') },
      publisher: { '@type': 'Organization', name: r.text('publisherName'), logo: r.url('logo') },
      mainEntityOfPage: r.url('url'),
    };
  },
  Product: (r) => {
    const price = r.price('price');
    const currency = r.currency('currency');
    if (r.text('price')) r.need('currency');
    const availability = r.option('availability');
    const url = r.url('url');
    const rating = r.rating();
    if (!r.text('price') && !r.text('ratingValue') && !r.text('ratingCount')) r.fail('price', 'offerOrRating');
    return {
      '@type': 'Product',
      name: r.text('name'),
      description: r.text('description'),
      image: r.url('image'),
      brand: { '@type': 'Brand', name: r.text('brand') },
      sku: r.text('sku'),
      offers: price === undefined ? undefined : { '@type': 'Offer', price, priceCurrency: currency, availability: schemaUrl(availability), url },
      aggregateRating: rating,
    };
  },
  FAQPage: (r, faq) => {
    const items: Json[] = [];
    faq.forEach((p, i) => {
      const q = p.a.trim();
      const a = p.b.trim();
      if (q && a) items.push({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } });
      else if (q || a) r.fail('faq', 'faqPair', i + 1);
    });
    if (!faq.some((p) => p.a.trim() || p.b.trim())) r.missing.push('faq');
    return { '@type': 'FAQPage', mainEntity: items };
  },
  LocalBusiness: (r) => {
    const lat = r.decimal('latitude', 'latitude', -90, 90);
    const lon = r.decimal('longitude', 'longitude', -180, 180);
    if (r.text('latitude')) r.need('longitude');
    if (r.text('longitude')) r.need('latitude');
    const hours = lines(r.text('hours')).map((l) => parseHours(l.text) ?? r.fail('hours', 'hours', l.line));
    return {
      '@type': r.option('businessType'),
      name: r.text('name'),
      image: r.url('image'),
      url: r.url('url'),
      telephone: r.text('telephone'),
      priceRange: r.text('priceRange'),
      address: r.address(),
      geo: lat === undefined || lon === undefined ? undefined : { '@type': 'GeoCoordinates', latitude: lat, longitude: lon },
      openingHoursSpecification: hours,
    };
  },
  Organization: (r) => ({
    '@type': 'Organization',
    name: r.text('name'),
    url: r.url('url'),
    logo: r.url('logo'),
    description: r.text('description'),
    email: r.email('email'),
    telephone: r.text('telephone'),
    sameAs: lines(r.text('sameAs')).map((l) => (isUrl(l.text) ? l.text : r.fail('sameAs', 'url', l.line))),
  }),
  Event: (r) => {
    let offset = r.text('offset');
    if (offset && !/^(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/.test(offset)) {
      r.fail('offset', 'offset');
      offset = '';
    }
    const moment = (date: string | undefined, time: string | undefined) => (date && time ? `${date}T${time}${offset}` : date);
    const startDate = r.date('startDate');
    const startTime = r.time('startTime');
    const endDate = r.date('endDate');
    const endTime = r.time('endTime');
    if (r.text('endTime')) r.need('endDate');
    if (startDate && endDate && (endDate < startDate || (endDate === startDate && startTime && endTime && endTime < startTime))) {
      r.fail('endDate', 'before');
    }
    const mode = r.option('attendance');
    if (mode !== 'online') r.need('city');
    if (mode !== 'offline') r.need('onlineUrl');
    const place = mode === 'online' ? undefined : { '@type': 'Place', name: r.text('venue'), address: r.address() };
    const virtual = mode === 'offline' ? undefined : { '@type': 'VirtualLocation', url: r.url('onlineUrl') };
    const price = r.price('price');
    const currency = r.currency('currency');
    if (r.text('price')) r.need('currency');
    const url = r.url('url');
    const modeName = { offline: 'OfflineEventAttendanceMode', online: 'OnlineEventAttendanceMode', mixed: 'MixedEventAttendanceMode' }[mode]!;
    return {
      '@type': 'Event',
      name: r.text('name'),
      description: r.text('description'),
      image: r.url('image'),
      startDate: moment(startDate, startTime),
      endDate: moment(endDate, endTime),
      eventStatus: schemaUrl(r.option('eventStatus')),
      eventAttendanceMode: schemaUrl(modeName),
      location: place && virtual ? [virtual, place] : (place ?? virtual),
      organizer: { '@type': 'Organization', name: r.text('organizer') },
      offers: price === undefined ? undefined : { '@type': 'Offer', price, priceCurrency: currency, url },
      url: price === undefined ? url : undefined,
    };
  },
  Recipe: (r) => {
    const prep = r.integer('prepTime', 'minutes', 0);
    const cook = r.integer('cookTime', 'minutes', 0);
    const calories = r.integer('calories', 'number', 0);
    return {
      '@type': 'Recipe',
      name: r.text('name'),
      image: r.url('image'),
      description: r.text('description'),
      author: { '@type': 'Person', name: r.text('authorName') },
      datePublished: r.date('datePublished'),
      prepTime: minutes(prep),
      cookTime: minutes(cook),
      totalTime: prep !== undefined && cook !== undefined ? minutes(prep + cook) : undefined,
      recipeYield: r.text('yield'),
      recipeCategory: r.text('category'),
      recipeCuisine: r.text('cuisine'),
      nutrition: { '@type': 'NutritionInformation', calories: calories === undefined ? undefined : `${calories} calories` },
      recipeIngredient: lines(r.text('ingredients')).map((l) => l.text),
      recipeInstructions: lines(r.text('instructions')).map((l) => ({ '@type': 'HowToStep', text: l.text })),
      keywords: r.text('keywords'),
      aggregateRating: r.rating(),
    };
  },
  BreadcrumbList: (r, _faq, crumbs) => {
    const rows = crumbs.map((p, i) => ({ name: p.a.trim(), url: p.b.trim(), line: i + 1 })).filter((p) => p.name || p.url);
    if (rows.length === 0) r.missing.push('crumbs');
    else if (rows.length < 2) r.fail('crumbs', 'crumbCount');
    const items = rows.map((row, i) => {
      if (!row.name) r.fail('crumbs', 'crumbName', row.line);
      const valid = isUrl(row.url);
      // l'ultima voce è la pagina corrente: l'indirizzo è facoltativo
      if (row.url ? !valid : i < rows.length - 1) r.fail('crumbs', 'crumbUrl', row.line);
      return { '@type': 'ListItem', position: i + 1, name: row.name, item: valid ? row.url : undefined };
    });
    return { '@type': 'BreadcrumbList', itemListElement: items };
  },
  JobPosting: (r) => {
    const posted = r.date('datePosted');
    const through = r.date('validThrough');
    if (posted && through && through < posted) r.fail('validThrough', 'before');
    const remote = r.option('remote') === 'yes';
    if (remote) r.need('applicantCountry');
    else {
      r.need('city');
      r.need('country');
    }
    const min = r.price('salaryMin');
    const max = r.price('salaryMax');
    const currency = r.currency('currency');
    if (r.text('salaryMin') || r.text('salaryMax')) r.need('currency');
    // confronto in centesimi interi
    const cents = (v: string) => {
      const [int, dec = ''] = v.split('.');
      return Number(int) * 100 + Number(dec.padEnd(2, '0'));
    };
    const reversed = min !== undefined && max !== undefined && cents(max) < cents(min);
    if (reversed) r.fail('salaryMax', 'salaryRange');
    const amount = min !== undefined && max !== undefined && min !== max ? { minValue: min, maxValue: max } : { value: min ?? max };
    return {
      '@type': 'JobPosting',
      title: r.text('jobTitle'),
      description: r.text('description'),
      datePosted: posted,
      validThrough: through,
      employmentType: r.option('employmentType'),
      hiringOrganization: { '@type': 'Organization', name: r.text('orgName'), sameAs: r.url('orgUrl'), logo: r.url('logo') },
      jobLocationType: remote ? 'TELECOMMUTE' : undefined,
      applicantLocationRequirements: remote ? { '@type': 'Country', name: r.country('applicantCountry') } : undefined,
      jobLocation: remote && !r.text('city') ? undefined : { '@type': 'Place', address: r.address() },
      baseSalary:
        (min === undefined && max === undefined) || currency === undefined || reversed
          ? undefined
          : { '@type': 'MonetaryAmount', currency, value: { '@type': 'QuantitativeValue', ...amount, unitText: r.option('salaryUnit') } },
    };
  },
};

export function buildSchema(type: SchemaType, values: Readonly<Record<string, string>>, faq: readonly Pair[] = [], crumbs: readonly Pair[] = []): SchemaResult {
  const reader = new Reader(values, FIELDS[type]);
  const body = BUILDERS[type](reader, faq, crumbs);
  const data = { '@context': 'https://schema.org', ...(prune(body) as Json | undefined ?? { '@type': body['@type'] }) };
  return { data, missing: reader.missing, errors: reader.errors };
}

/**
 * JSON da mettere dentro <script>: «<», «>» e «&» diventano sequenze \u, così nessun testo può chiudere il tag
 * («</script>») o aprire un commento HTML. Il JSON resta identico per chi lo legge.
 */
export function safeJson(data: unknown): string {
  return JSON.stringify(data, null, 2).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

export function scriptTag(data: unknown): string {
  return `<script type="application/ld+json">\n${safeJson(data)}\n</script>\n`;
}
