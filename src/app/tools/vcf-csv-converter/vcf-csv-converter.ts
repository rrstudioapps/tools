// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Rubriche vCard 2.1, 3.0 (RFC 2426) e 4.0 (RFC 6350) ↔ CSV con le colonne di Google Contatti e Outlook.
import { neutralizeFormula } from '../csv-json-converter/convert';
import { escapeText, joinLines } from '../ics-vcard-generator/ics-vcard-generator';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_CONTACTS = 10_000;

export const PHONE_TYPES = ['cell', 'home', 'work', 'fax', 'other'] as const;
export const PLACE_TYPES = ['home', 'work', 'other'] as const;
export const ADDRESS_PARTS = ['street', 'city', 'region', 'postcode', 'country', 'pobox', 'ext'] as const;
export const SCALARS = ['fn', 'prefix', 'given', 'middle', 'family', 'suffix', 'nickname', 'org', 'department', 'title', 'birthday', 'note', 'categories'] as const;

export type PhoneType = (typeof PHONE_TYPES)[number];
export type PlaceType = (typeof PLACE_TYPES)[number];
export type AddressPart = (typeof ADDRESS_PARTS)[number];
export type Scalar = (typeof SCALARS)[number];

export type Address = { type: PlaceType } & Record<AddressPart, string>;

export type Contact = Record<Scalar, string> & {
  phones: { type: PhoneType; value: string }[];
  emails: { type: PlaceType; value: string }[];
  addresses: Address[];
  urls: string[];
};

export type VcardVersion = '3.0' | '4.0';
export type CsvStyle = 'google' | 'outlook';

export function emptyContact(): Contact {
  const scalars = Object.fromEntries(SCALARS.map((s) => [s, ''])) as Record<Scalar, string>;
  return { ...scalars, phones: [], emails: [], addresses: [], urls: [] };
}

const emptyAddress = (type: PlaceType): Address => ({ type, street: '', city: '', region: '', postcode: '', country: '', pobox: '', ext: '' });

export function displayName(c: Contact): string {
  return c.fn || [c.prefix, c.given, c.middle, c.family, c.suffix].filter(Boolean).join(' ') || c.nickname || c.org || c.emails[0]?.value || c.phones[0]?.value || '';
}

const isBlank = (c: Contact) => SCALARS.every((s) => !c[s]) && !c.phones.length && !c.emails.length && !c.addresses.length && !c.urls.length;

// ---------------------------------------------------------------- byte e charset

/** Un carattere per byte: le righe si analizzano così e ogni valore si decodifica col proprio charset. */
function toBinary(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}

/** I file UTF-16 (alcune esportazioni di Outlook) si riportano in UTF-8. */
export function normalizeEncoding(bytes: Uint8Array): Uint8Array {
  const le = bytes[0] === 0xff && bytes[1] === 0xfe;
  if (le || (bytes[0] === 0xfe && bytes[1] === 0xff)) return new TextEncoder().encode(new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(bytes));
  return bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
}

function decode(bin: string, charset: string): string {
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  if (charset) {
    try {
      return new TextDecoder(charset).decode(bytes);
    } catch {
      /* charset sconosciuto */
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function looksLikeVcard(bytes: Uint8Array): boolean {
  return /^\s*BEGIN:VCARD/i.test(toBinary(normalizeEncoding(bytes).subarray(0, 4096)));
}

// ---------------------------------------------------------------- lettura vCard

interface Property {
  group: string;
  name: string;
  params: Map<string, string[]>;
  raw: string;
}

function splitOutsideQuotes(s: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (const c of s) {
    if (c === '"') quoted = !quoted;
    if (c === sep && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function parseProperty(line: string): Property | null {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length && colon < 0; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ':' && !quoted) colon = i;
  }
  if (colon < 0) return null;
  const [head, ...rest] = splitOutsideQuotes(line.slice(0, colon), ';');
  const dot = head.lastIndexOf('.');
  const params = new Map<string, string[]>();
  for (const item of rest) {
    const eq = item.indexOf('=');
    let key = eq < 0 ? 'TYPE' : item.slice(0, eq).trim().toUpperCase();
    const value = (eq < 0 ? item : item.slice(eq + 1)).trim();
    // vCard 2.1 scrive i valori senza nome del parametro
    if (eq < 0 && /^(QUOTED-PRINTABLE|BASE64|8BIT|7BIT)$/i.test(value)) key = 'ENCODING';
    const values = value.replace(/"/g, '').split(',').map((v) => v.trim()).filter(Boolean);
    params.set(key, [...(params.get(key) ?? []), ...values]);
  }
  return { group: head.slice(0, Math.max(dot, 0)).toLowerCase(), name: head.slice(dot + 1).trim().toUpperCase(), params, raw: line.slice(colon + 1) };
}

/** Toglie le pieghe delle righe; nella 2.1 lo spazio della continuazione fa parte del testo. */
function unfold(lines: string[], keepSpace: boolean): string[] {
  const out: string[] = [];
  // si accumula a pezzi: foto in base64 lunghe migliaia di righe non devono costare quadraticamente
  let pieces: string[] = [];
  let quotedPrintable = false;
  let base64 = false;
  let soft = false;
  const push = () => {
    if (pieces.length) out.push(pieces.join(''));
    pieces = [];
  };
  for (const line of lines) {
    if (soft) pieces.push(line);
    else if (/^[ \t]/.test(line) && pieces.length) pieces.push(keepSpace && !base64 ? line : line.slice(1));
    else {
      push();
      if (!line) continue;
      pieces = [line];
      const colon = line.indexOf(':');
      const head = colon < 0 ? line : line.slice(0, colon);
      quotedPrintable = /QUOTED-PRINTABLE/i.test(head);
      base64 = /;(ENCODING=)?(BASE64|B)(;|$)/i.test(head);
    }
    // interruzione morbida della quoted-printable: «=» in fondo alla riga
    const last = pieces.length - 1;
    soft = quotedPrintable && !!pieces[last]?.endsWith('=');
    if (soft) pieces[last] = pieces[last].slice(0, -1);
  }
  push();
  return out;
}

/** Divide un valore strutturato o a elenco rispettando gli escape e li scioglie. */
export function splitValue(value: string, separator: string, legacy = false): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    const next = value[i + 1];
    if (c === '\\' && next !== undefined && (next === '\\' || next === ';' || (!legacy && ',nN'.includes(next)))) {
      cur += next === 'n' || next === 'N' ? '\n' : next;
      i++;
    } else if (separator && c === separator) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function valueOf(p: Property): string {
  let raw = p.raw;
  if (p.params.get('ENCODING')?.some((e) => e.toUpperCase() === 'QUOTED-PRINTABLE')) {
    raw = raw.replace(/=([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  }
  return decode(raw, p.params.get('CHARSET')?.[0] ?? '').replace(/\r\n?/g, '\n');
}

function typesOf(p: Property, label: string): string[] {
  return [...(p.params.get('TYPE') ?? []), label].map((t) => t.toLowerCase());
}

export function phoneType(types: readonly string[]): PhoneType {
  const t = types.join(' ').toLowerCase();
  if (/fax/.test(t)) return 'fax';
  if (/cell|mobile|iphone|cellulare/.test(t)) return 'cell';
  if (/work|business|lavoro|ufficio/.test(t)) return 'work';
  return /home|casa/.test(t) ? 'home' : 'other';
}

export function placeType(types: readonly string[]): PlaceType {
  const t = types.join(' ').toLowerCase();
  if (/work|business|lavoro|ufficio/.test(t)) return 'work';
  return /home|casa/.test(t) ? 'home' : 'other';
}

/** Porta una data nelle forme `AAAA-MM-GG` o `--MM-GG`; se non la riconosce la lascia com'è. */
export function normalizeDate(value: string, monthFirst = false): string {
  const v = value.trim();
  let y = '';
  let m: number;
  let d: number;
  let hit = /^(\d{4})-?(\d{2})-?(\d{2})(T.*)?$/.exec(v);
  if (hit) [y, m, d] = [hit[1], Number(hit[2]), Number(hit[3])];
  else if ((hit = /^--(\d{2})-?(\d{2})$/.exec(v))) [m, d] = [Number(hit[1]), Number(hit[2])];
  else if ((hit = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v))) {
    const a = Number(hit[1]);
    const b = Number(hit[2]);
    const mdy = b > 12 || (a <= 12 && monthFirst);
    [y, m, d] = [hit[3], mdy ? a : b, mdy ? b : a];
  } else return v;
  const days = new Date(Date.UTC(y ? Number(y) : 2000, m, 0)).getUTCDate();
  if (m < 1 || m > 12 || d < 1 || d > days) return v;
  const md = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // Apple usa l'anno 1604 per i compleanni senza anno
  return y && y !== '1604' ? `${y}-${md}` : `--${md}`;
}

function contactFromCard(lines: string[], onPhoto: () => void): Contact {
  const legacy = lines.some((l) => /^VERSION:\s*2\.1/i.test(l));
  const props = unfold(lines, legacy).map(parseProperty).filter((p): p is Property => p !== null);
  // Apple: l'etichetta sta in una riga a parte dello stesso gruppo (item1.X-ABLABEL)
  const labels = new Map<string, string>();
  for (const p of props) if (p.name === 'X-ABLABEL' && p.group) labels.set(p.group, valueOf(p).replace(/^_\$!<|>!\$_$/g, ''));

  const c = emptyContact();
  for (const p of props) {
    const label = labels.get(p.group) ?? '';
    const text = () => splitValue(valueOf(p), '', legacy)[0].trim();
    const parts = (sep: string) => splitValue(valueOf(p), sep, legacy).map((s) => s.trim());
    switch (p.name) {
      case 'FN':
        c.fn = text();
        break;
      case 'N': {
        // i componenti possono essere elenchi separati da virgola
        const n = parts(';').map((s) => s.replace(/,(?=\S)/g, ', '));
        [c.family = '', c.given = '', c.middle = '', c.prefix = '', c.suffix = ''] = n;
        break;
      }
      case 'NICKNAME':
        c.nickname = parts(',').filter(Boolean).join(', ');
        break;
      case 'ORG': {
        const [org = '', ...units] = parts(';');
        c.org = org;
        c.department = units.filter(Boolean).join(', ');
        break;
      }
      case 'TITLE':
        c.title = text();
        break;
      case 'BDAY':
        c.birthday = normalizeDate(text());
        break;
      case 'NOTE':
        c.note = [c.note, text()].filter(Boolean).join('\n');
        break;
      case 'CATEGORIES':
        c.categories = [c.categories, ...parts(',')].filter(Boolean).join(', ');
        break;
      case 'TEL': {
        const value = text().replace(/^tel:/i, '').replace(/;ext=(\d+).*$/i, ' ext. $1').replace(/;.*$/, '');
        if (value) c.phones.push({ type: phoneType(typesOf(p, label)), value });
        break;
      }
      case 'EMAIL': {
        const value = text().replace(/^mailto:/i, '');
        if (value) c.emails.push({ type: placeType(typesOf(p, label)), value });
        break;
      }
      case 'ADR': {
        const a = emptyAddress(placeType(typesOf(p, label)));
        [a.pobox = '', a.ext = '', a.street = '', a.city = '', a.region = '', a.postcode = '', a.country = ''] = parts(';');
        if (ADDRESS_PARTS.some((k) => a[k])) c.addresses.push(a);
        break;
      }
      case 'URL': {
        // l'indirizzo web non è TEXT: di solito senza escape, ma alcuni programmi scrivono «\:»
        const url = valueOf(p).replace(/\\([:,;\\])/g, '$1').trim();
        if (url) c.urls.push(url);
        break;
      }
      case 'PHOTO':
        onPhoto();
        break;
    }
  }
  return c;
}

export interface ReadResult {
  contacts: Contact[];
  photos: number;
  /** Oltre il limite di contatti. */
  truncated: boolean;
}

export function parseVcards(bytes: Uint8Array): ReadResult {
  const result: ReadResult = { contacts: [], photos: 0, truncated: false };
  let card: string[] | null = null;
  let depth = 0;
  for (const line of toBinary(normalizeEncoding(bytes)).split(/\r\n|\r|\n/)) {
    if (/^\s*BEGIN:VCARD\s*$/i.test(line)) {
      if (depth++ === 0) card = [];
    } else if (/^\s*END:VCARD\s*$/i.test(line) && depth > 0) {
      if (--depth === 0 && card) {
        const contact = contactFromCard(card, () => result.photos++);
        if (!isBlank(contact)) {
          if (result.contacts.length >= MAX_CONTACTS) {
            result.truncated = true;
            break;
          }
          result.contacts.push(contact);
        }
        card = null;
      }
    } else if (depth === 1) card?.push(line); // le schede annidate (AGENT, 2.1) si saltano
  }
  return result;
}

// ---------------------------------------------------------------- scrittura vCard

export function toVcard(contacts: readonly Contact[], version: VcardVersion): string {
  const v4 = version === '4.0';
  const type = (t: string) => (v4 ? t : t.toUpperCase());
  const typed = (t: string) => (t === 'other' ? '' : `;TYPE=${type(t)}`);
  return contacts
    .map((c) => {
      const lines = ['BEGIN:VCARD', `VERSION:${version}`];
      const names = [c.family, c.given, c.middle, c.prefix, c.suffix];
      lines.push(`N:${names.map(escapeText).join(';')}`, `FN:${escapeText(displayName(c))}`);
      if (c.nickname) lines.push(`NICKNAME:${escapeText(c.nickname)}`);
      if (c.org || c.department) lines.push(`ORG:${escapeText(c.org)}${c.department ? ';' + escapeText(c.department) : ''}`);
      if (c.title) lines.push(`TITLE:${escapeText(c.title)}`);
      for (const p of c.phones) lines.push(`TEL${p.type === 'other' ? '' : `;TYPE=${type(p.type)}`}:${oneLine(p.value)}`);
      for (const e of c.emails) lines.push(`EMAIL${typed(e.type)}:${oneLine(e.value)}`);
      for (const a of c.addresses) {
        lines.push(`ADR${typed(a.type)}:${[a.pobox, a.ext, a.street, a.city, a.region, a.postcode, a.country].map(escapeText).join(';')}`);
      }
      for (const u of c.urls) lines.push(`URL:${oneLine(u)}`);
      let note = c.note;
      if (c.birthday) {
        const full = /^\d{4}-\d{2}-\d{2}$/.test(c.birthday);
        const noYear = /^--\d{2}-\d{2}$/.test(c.birthday);
        if (v4) lines.push(full || noYear ? `BDAY:${full ? c.birthday.replace(/-/g, '') : '--' + c.birthday.slice(2).replace('-', '')}` : `BDAY;VALUE=text:${escapeText(c.birthday)}`);
        else if (full) lines.push(`BDAY:${c.birthday}`);
        // la 3.0 non ha date senza anno o in testo libero: finiscono nelle note
        else note = [note, `BDAY ${c.birthday}`].filter(Boolean).join('\n');
      }
      if (note) lines.push(`NOTE:${escapeText(note)}`);
      if (c.categories) lines.push(`CATEGORIES:${c.categories.split(',').map((s) => escapeText(s.trim())).join(',')}`);
      lines.push('END:VCARD');
      return joinLines(lines);
    })
    .join('');
}

/** Un valore non strutturato non deve poter aprire una riga nuova (e quindi una proprietà falsa). */
// eslint-disable-next-line no-control-regex
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();

// ---------------------------------------------------------------- CSV in uscita

function column(header: string, value: (c: Contact) => string): [string, (c: Contact) => string] {
  return [header, value];
}

function googleColumns(contacts: readonly Contact[]) {
  const max = (f: (c: Contact) => number) => contacts.reduce((n, c) => Math.max(n, f(c)), 1);
  const cols = [
    column('First Name', firstName),
    column('Middle Name', (c) => c.middle),
    column('Last Name', (c) => c.family),
    column('Name Prefix', (c) => c.prefix),
    column('Name Suffix', (c) => c.suffix),
    column('Nickname', (c) => c.nickname),
    column('Organization Name', (c) => c.org),
    column('Organization Title', (c) => c.title),
    column('Organization Department', (c) => c.department),
    column('Birthday', (c) => c.birthday),
    column('Notes', (c) => c.note),
    column('Labels', (c) => c.categories.split(', ').filter(Boolean).join(' ::: ')),
  ];
  const labels: Record<string, string> = { cell: 'Mobile', home: 'Home', work: 'Work', fax: 'Fax', other: 'Other' };
  for (let i = 0; i < max((c) => c.emails.length); i++) {
    cols.push(column(`E-mail ${i + 1} - Label`, (c) => labels[c.emails[i]?.type] ?? ''), column(`E-mail ${i + 1} - Value`, (c) => c.emails[i]?.value ?? ''));
  }
  for (let i = 0; i < max((c) => c.phones.length); i++) {
    cols.push(column(`Phone ${i + 1} - Label`, (c) => labels[c.phones[i]?.type] ?? ''), column(`Phone ${i + 1} - Value`, (c) => c.phones[i]?.value ?? ''));
  }
  const parts: [string, AddressPart][] = [
    ['Street', 'street'], ['City', 'city'], ['PO Box', 'pobox'], ['Region', 'region'], ['Postal Code', 'postcode'], ['Country', 'country'], ['Extended Address', 'ext'],
  ];
  for (let i = 0; i < max((c) => c.addresses.length); i++) {
    cols.push(column(`Address ${i + 1} - Label`, (c) => labels[c.addresses[i]?.type] ?? ''));
    for (const [name, key] of parts) cols.push(column(`Address ${i + 1} - ${name}`, (c) => c.addresses[i]?.[key] ?? ''));
  }
  for (let i = 0; i < max((c) => c.urls.length); i++) cols.push(column(`Website ${i + 1} - Value`, (c) => c.urls[i] ?? ''));
  return cols;
}

/** Il nome completo non ha una colonna: se manca nome e cognome va nel campo del nome. */
const firstName = (c: Contact) => c.given || (!c.family && c.fn !== c.org ? c.fn : '');

/** Colonne di Outlook: hanno posti fissi; ciò che non ci sta resta fuori (vedi `lost`). */
function outlookRow(c: Contact): { cells: Record<string, string>; lost: number } {
  const cells: Record<string, string> = Object.fromEntries(OUTLOOK_HEADERS.map((h) => [h, '']));
  let lost = 0;
  const put = (slots: readonly string[], value: string) => {
    const free = slots.find((s) => !cells[s]);
    if (free) cells[free] = value;
    else lost++;
  };
  Object.assign(cells, {
    'First Name': firstName(c),
    'Middle Name': c.middle,
    'Last Name': c.family,
    Title: c.prefix,
    Suffix: c.suffix,
    Nickname: c.nickname,
    Company: c.org,
    'Job Title': c.title,
    Department: c.department,
    Birthday: c.birthday,
    Notes: c.note,
    Categories: c.categories.split(', ').filter(Boolean).join(';'),
  });
  for (const e of c.emails) put(['E-mail Address', 'E-mail 2 Address', 'E-mail 3 Address'], e.value);
  const phoneSlots: Record<PhoneType, string[]> = {
    cell: ['Mobile Phone', 'Other Phone'],
    home: ['Home Phone', 'Home Phone 2', 'Other Phone'],
    work: ['Business Phone', 'Business Phone 2', 'Other Phone'],
    fax: ['Business Fax', 'Home Fax'],
    other: ['Other Phone', 'Primary Phone'],
  };
  for (const p of c.phones) put(phoneSlots[p.type], p.value);
  const used = new Set<string>();
  for (const a of c.addresses) {
    const preferred = a.type === 'work' ? 'Business' : a.type === 'home' ? 'Home' : 'Other';
    const prefix = [preferred, 'Other'].find((p) => !used.has(p));
    if (!prefix) {
      lost++;
      continue;
    }
    used.add(prefix);
    cells[`${prefix} Street`] = [a.street, a.ext, a.pobox].filter(Boolean).join('\n');
    cells[`${prefix} City`] = a.city;
    cells[`${prefix} State`] = a.region;
    cells[`${prefix} Postal Code`] = a.postcode;
    cells[`${prefix} Country/Region`] = a.country;
  }
  for (const u of c.urls) put(['Web Page'], u);
  return { cells, lost };
}

const OUTLOOK_HEADERS = [
  'First Name', 'Middle Name', 'Last Name', 'Title', 'Suffix', 'Nickname', 'E-mail Address', 'E-mail 2 Address', 'E-mail 3 Address', 'Mobile Phone',
  'Home Phone', 'Home Phone 2', 'Business Phone', 'Business Phone 2', 'Home Fax', 'Business Fax', 'Other Phone', 'Primary Phone',
  ...['Home', 'Business', 'Other'].flatMap((p) => ['Street', 'City', 'State', 'Postal Code', 'Country/Region'].map((s) => `${p} ${s}`)),
  'Company', 'Job Title', 'Department', 'Web Page', 'Birthday', 'Notes', 'Categories',
];

/** Come `neutralizeFormula`, ma lascia stare i telefoni con il «+» e i compleanni senza anno (`--MM-GG`). */
const safeCell = (s: string) => (/^(\+[\d ().\/-]+|--\d\d-\d\d)$/.test(s) ? s : neutralizeFormula(s));

export function toCsvRows(contacts: readonly Contact[], style: CsvStyle, neutralize: boolean): { rows: string[][]; lost: number } {
  let header: string[];
  let lost = 0;
  let body: string[][];
  if (style === 'google') {
    const cols = googleColumns(contacts);
    header = cols.map((c) => c[0]);
    body = contacts.map((contact) => cols.map((c) => c[1](contact)));
  } else {
    header = OUTLOOK_HEADERS;
    body = contacts.map((contact) => {
      const r = outlookRow(contact);
      lost += r.lost;
      return header.map((h) => r.cells[h]);
    });
  }
  return { rows: [header, ...(neutralize ? body.map((r) => r.map(safeCell)) : body)], lost };
}

// ---------------------------------------------------------------- CSV in ingresso: abbinamento colonne

export type Target = '' | Scalar | 'url' | `phone.${PhoneType | 'auto'}` | `email.${PlaceType | 'auto'}` | `adr.${PlaceType | 'auto'}.${AddressPart}`;

export const TARGETS: readonly Target[] = [
  '',
  ...SCALARS,
  ...PHONE_TYPES.map((t) => `phone.${t}` as const),
  ...PLACE_TYPES.map((t) => `email.${t}` as const),
  ...PLACE_TYPES.flatMap((t) => ADDRESS_PARTS.map((p) => `adr.${t}.${p}` as const)),
  'url',
];

export interface Mapping {
  target: Target;
  /** Colonne numerate (Google): chi ha lo stesso `slot` forma un unico recapito. */
  slot: string;
  /** Colonna che contiene l'etichetta del recapito (casa, lavoro…), -1 se non c'è. */
  labelColumn: number;
}

const ALIASES: Record<string, Target> = {
  'first name': 'given', 'given name': 'given', nome: 'given', 'middle name': 'middle', 'additional name': 'middle', 'secondo nome': 'middle',
  'last name': 'family', 'family name': 'family', surname: 'family', cognome: 'family', name: 'fn', 'full name': 'fn', 'display name': 'fn', 'nome completo': 'fn',
  'name prefix': 'prefix', 'name suffix': 'suffix', suffix: 'suffix', suffisso: 'suffix', nickname: 'nickname', soprannome: 'nickname',
  company: 'org', organization: 'org', 'organization name': 'org', 'organization 1 - name': 'org', società: 'org', azienda: 'org',
  department: 'department', 'organization department': 'department', 'organization 1 - department': 'department', reparto: 'department',
  'job title': 'title', 'organization title': 'title', 'organization 1 - title': 'title', posizione: 'title', qualifica: 'title',
  birthday: 'birthday', compleanno: 'birthday', notes: 'note', note: 'note', labels: 'categories', 'group membership': 'categories', categories: 'categories', categorie: 'categories',
  'mobile phone': 'phone.cell', mobile: 'phone.cell', cellulare: 'phone.cell', 'telefono cellulare': 'phone.cell',
  'home phone': 'phone.home', 'home phone 2': 'phone.home', 'abitazione': 'phone.home', 'telefono abitazione': 'phone.home',
  'business phone': 'phone.work', 'business phone 2': 'phone.work', 'company main phone': 'phone.work', 'telefono ufficio': 'phone.work',
  'home fax': 'phone.fax', 'business fax': 'phone.fax', 'other fax': 'phone.fax',
  phone: 'phone.other', telefono: 'phone.other', 'other phone': 'phone.other', 'primary phone': 'phone.other',
  'e-mail address': 'email.other', 'e-mail 2 address': 'email.other', 'e-mail 3 address': 'email.other', email: 'email.other', 'e-mail': 'email.other',
  'indirizzo posta elettronica': 'email.other',
  'web page': 'url', 'personal web page': 'url', website: 'url', 'pagina web': 'url',
};

const OUTLOOK_PARTS: Record<string, AddressPart> = { street: 'street', city: 'city', state: 'region', 'postal code': 'postcode', 'country/region': 'country' };
const GOOGLE_PARTS: Record<string, AddressPart> = {
  street: 'street', city: 'city', region: 'region', 'postal code': 'postcode', country: 'country', 'po box': 'pobox', 'extended address': 'ext',
};

export function autoMap(headers: readonly string[]): Mapping[] {
  const names = headers.map((h) => h.trim().toLowerCase());
  const outlook = names.includes('e-mail address') || names.includes('business phone');
  return names.map((name) => {
    const plain = (target: Target): Mapping => ({ target, slot: '', labelColumn: -1 });
    const g = /^(e-mail|phone|address|website) (\d+) - (.+)$/.exec(name);
    if (g) {
      const [, kind, n, field] = g;
      const label = names.findIndex((x) => x === `${kind} ${n} - label` || x === `${kind} ${n} - type`);
      const slotted = (target: Target): Mapping => ({ target, slot: kind + n, labelColumn: label });
      if (kind === 'website') return plain(field === 'value' ? 'url' : '');
      if (kind === 'address') return GOOGLE_PARTS[field] ? slotted(`adr.auto.${GOOGLE_PARTS[field]}`) : plain('');
      if (field !== 'value') return plain('');
      return slotted(kind === 'phone' ? 'phone.auto' : 'email.auto');
    }
    const o = /^(home|business|other) (street|city|state|postal code|country\/region)$/.exec(name);
    if (o) {
      const type = o[1] === 'business' ? 'work' : (o[1] as PlaceType);
      return plain(`adr.${type}.${OUTLOOK_PARTS[o[2]]}`);
    }
    // «Title» in Outlook è il titolo di cortesia, altrove di solito la qualifica
    if (name === 'title') return plain(outlook ? 'prefix' : 'title');
    return plain(Object.hasOwn(ALIASES, name) ? ALIASES[name] : '');
  });
}

export function contactsFromRows(rows: readonly (readonly string[])[], mapping: readonly Mapping[], monthFirst = false): ReadResult {
  const result: ReadResult = { contacts: [], photos: 0, truncated: false };
  for (const row of rows) {
    const c = emptyContact();
    const addresses = new Map<string, Address>();
    mapping.forEach((m, i) => {
      let value = (row[i] ?? '').trim();
      if (!m.target || !value) return;
      // toglie l'apice messo per non far eseguire il testo come formula
      if (/^'[=+\-@]/.test(value)) value = value.slice(1);
      const label = m.labelColumn >= 0 ? (row[m.labelColumn] ?? '') : '';
      const [kind, type, part] = m.target.split('.');
      const many = () => value.split(' ::: ').map((v) => v.trim()).filter(Boolean);
      if (kind === 'phone') {
        for (const v of many()) c.phones.push({ type: type === 'auto' ? phoneType([label]) : (type as PhoneType), value: v });
      } else if (kind === 'email') {
        for (const v of many()) c.emails.push({ type: type === 'auto' ? placeType([label]) : (type as PlaceType), value: v });
      } else if (kind === 'adr') {
        const place = type === 'auto' ? placeType([label]) : (type as PlaceType);
        const key = m.slot || place;
        const a = addresses.get(key) ?? emptyAddress(place);
        a[part as AddressPart] = [a[part as AddressPart], value].filter(Boolean).join(', ');
        addresses.set(key, a);
      } else if (kind === 'url') c.urls.push(...many());
      else if (kind === 'birthday') c.birthday = normalizeDate(value, monthFirst);
      else if (kind === 'categories') {
        // Google antepone «* » ai gruppi di sistema
        c.categories = [c.categories, ...value.split(/ ::: |;|,/).map((v) => v.replace(/^\*\s*/, '').trim())].filter(Boolean).join(', ');
      } else {
        const key = kind as Scalar;
        c[key] = [c[key], value].filter(Boolean).join(key === 'note' ? '\n' : ' ');
      }
    });
    c.addresses = [...addresses.values()];
    if (isBlank(c)) continue;
    if (result.contacts.length >= MAX_CONTACTS) {
      result.truncated = true;
      break;
    }
    result.contacts.push(c);
  }
  return result;
}

// ---------------------------------------------------------------- doppioni

/** Parole del nome in ordine alfabetico: «Rossi Mario» e «Mario Rossi» coincidono. */
const nameKey = (c: Contact) =>
  (c.fn || [c.given, c.middle, c.family].join(' ')).toLowerCase().normalize('NFC').split(/\s+/).filter(Boolean).sort().join(' ');

export function phoneKey(value: string): string {
  const digits = value.replace(/[^\d+]/g, '').replace(/^(\+|00)39/, '');
  return digits.replace(/\D/g, '');
}

function contactKeys(c: Contact): string[] {
  return [...c.emails.map((e) => 'e:' + e.value.toLowerCase()), ...c.phones.map((p) => phoneKey(p.value)).filter((k) => k.length >= 6).map((k) => 't:' + k)];
}

function union<T>(a: T[], b: T[], key: (x: T) => string): T[] {
  const seen = new Set(a.map(key));
  return [...a, ...b.filter((x) => !seen.has(key(x)) && !!seen.add(key(x)))];
}

function merge(a: Contact, b: Contact): Contact {
  const out = { ...a };
  for (const s of SCALARS) if (!out[s]) out[s] = b[s];
  if (a.note && b.note && !a.note.includes(b.note)) out.note = `${a.note}\n${b.note}`;
  out.categories = union(a.categories.split(', ').filter(Boolean), b.categories.split(', ').filter(Boolean), (x) => x).join(', ');
  out.phones = union(a.phones, b.phones, (p) => phoneKey(p.value) || p.value);
  out.emails = union(a.emails, b.emails, (e) => e.value.toLowerCase());
  out.addresses = union(a.addresses, b.addresses, (x) => ADDRESS_PARTS.map((p) => x[p].toLowerCase()).join('|'));
  out.urls = union(a.urls, b.urls, (u) => u);
  return out;
}

/**
 * Unisce i doppioni. Due schede sono la stessa persona se hanno un recapito in comune e nomi compatibili
 * (uguali anche a parole invertite, o uno assente), oppure lo stesso nome e una delle due è senza recapiti.
 * Omonimi con recapiti diversi restano separati.
 */
export function mergeDuplicates(contacts: readonly Contact[]): { contacts: Contact[]; removed: number } {
  const out: Contact[] = [];
  // nome e recapiti di ogni scheda unita, calcolati una volta sola
  const info: { name: string; keys: string[] }[] = [];
  const index = new Map<string, Set<number>>();
  const add = (key: string, i: number) => {
    const set = index.get(key) ?? new Set<number>();
    index.set(key, set.add(i));
  };
  const find = (name: string, keys: string[]): number => {
    for (const key of keys) {
      for (const i of index.get(key) ?? []) if (!name || !info[i].name || name === info[i].name) return i;
    }
    if (name) {
      for (const i of index.get('n:' + name) ?? []) if (keys.length === 0 || info[i].keys.length === 0) return i;
    }
    return -1;
  };
  for (const c of contacts) {
    let i = find(nameKey(c), contactKeys(c));
    if (i < 0) i = out.push(c) - 1;
    else out[i] = merge(out[i], c);
    info[i] = { name: nameKey(out[i]), keys: contactKeys(out[i]) };
    for (const key of info[i].keys) add(key, i);
    if (info[i].name) add('n:' + info[i].name, i);
  }
  return { contacts: out, removed: contacts.length - out.length };
}
