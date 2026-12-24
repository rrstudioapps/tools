// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Lettura ed esportazione di BibTeX (e biblatex) e RIS. Logica pura. */
import { MAX_ENTRIES, cleanDoi, cleanPages, emptySource, normalize, parseName, type Name, type Source, type SourceType } from './source';

export const MAX_IMPORT = 500_000;

export interface Imported {
  sources: Source[];
  /** true se il limite di voci ha lasciato fuori qualcosa. */
  truncated: boolean;
}

// --- LaTeX -----------------------------------------------------------------------------------------------------------

const ACCENTS: Record<string, string> = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '=': '\u0304', '.': '\u0307', c: '\u0327', v: '\u030c', u: '\u0306', H: '\u030b', r: '\u030a', k: '\u0328' };
const LIGATURES: Record<string, string> = { ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'i' };

/** Toglie comandi e graffe di LaTeX restituendo testo Unicode. */
export function unLatex(s: string): string {
  return s
    .replace(/\\([`'^"~=.])\s*\{?\\?([A-Za-z])\}?/g, (_, a: string, c: string) => c + ACCENTS[a])
    .replace(/\\([cvuHrk])(?:\s+|\s*\{)\\?([A-Za-z])\}?/g, (_, a: string, c: string) => c + ACCENTS[a])
    .replace(/\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i)(?![A-Za-z])(?:\{\}|\s)?/g, (_, k: string) => LIGATURES[k])
    .replace(/\\(?:url|emph|textit|textbf|textsc|mbox)\s*/g, '')
    .replace(/\\([&%$#_{}])/g, (_, c: string) => (c === '{' ? '\u0001' : c === '}' ? '\u0002' : c))
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/``|''/g, '"')
    .replace(/(?<!\\)~/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\u0001/g, '{')
    .replace(/\u0002/g, '}')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFC');
}

// --- BibTeX: lettura -------------------------------------------------------------------------------------------------

interface BibEntry {
  type: string;
  fields: Map<string, string>;
}

const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Legge le voci di un file BibTeX: graffe annidate, virgolette, numeri, macro `@string` e concatenazione con `#`. */
export function readBibtex(text: string): BibEntry[] {
  const out: BibEntry[] = [];
  const macros = new Map<string, string>(MONTH_KEYS.map((m, i) => [m, String(i + 1)]));
  let i = 0;
  const n = text.length;
  const skip = () => {
    while (i < n && /\s/.test(text[i])) i++;
  };
  const word = (stop: RegExp): string => {
    const start = i;
    while (i < n && !stop.test(text[i])) i++;
    return text.slice(start, i).trim();
  };
  /** Contenuto fino alla chiusura bilanciata; `i` parte sull'apertura. */
  const delimited = (close: '}' | '"'): string => {
    const start = ++i;
    let depth = 0;
    for (; i < n; i++) {
      const c = text[i];
      if (c === '\\') i++;
      else if (c === close && depth === 0) break;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
    }
    return text.slice(start, i++);
  };
  const value = (): string => {
    let v = '';
    for (;;) {
      skip();
      if (text[i] === '{') v += delimited('}');
      else if (text[i] === '"') v += delimited('"');
      else {
        const w = word(/[,#})\s]/);
        v += macros.get(w.toLowerCase()) ?? w;
      }
      skip();
      if (text[i] !== '#') return v;
      i++;
    }
  };

  while (out.length <= MAX_ENTRIES) {
    const at = text.indexOf('@', i);
    if (at < 0) break;
    i = at + 1;
    const type = word(/[{(@]/).toLowerCase();
    if (!/^[a-z]+$/.test(type) || (text[i] !== '{' && text[i] !== '(')) continue;
    if (type === 'comment' || type === 'preamble') continue;
    i++;
    if (type !== 'string') {
      word(/[,})]/);
      if (text[i] === ',') i++;
    }
    const fields = new Map<string, string>();
    while (i < n) {
      skip();
      const name = word(/[=,})@]/).toLowerCase();
      if (text[i] !== '=') {
        if (text[i] === ',') {
          i++;
          continue;
        }
        break;
      }
      i++;
      const v = value();
      if (type === 'string') macros.set(name, v);
      else fields.set(name, v);
    }
    if (type !== 'string' && fields.size > 0) out.push({ type, fields });
  }
  return out;
}

/** Divide l'elenco di nomi su « and » fuori dalle graffe. */
function bibNames(raw: string): Name[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '{') depth++;
    else if (raw[i] === '}') depth--;
    else if (depth === 0) {
      const m = /^\s+and\s+/i.exec(raw.slice(i, i + 12));
      if (m) {
        parts.push(raw.slice(start, i));
        i += m[0].length - 1;
        start = i + 1;
      }
    }
  }
  parts.push(raw.slice(start));
  return parts
    .map((p) => p.trim())
    .filter((p) => p && p !== 'others')
    .map((p) => (p.startsWith('{') && p.endsWith('}') && !p.startsWith('{\\') ? parseName(`{${unLatex(p)}}`) : parseName(unLatex(p))))
    .filter((x): x is Name => x !== null);
}

const BIB_TYPES: Record<string, SourceType> = {
  book: 'book', mvbook: 'book', booklet: 'book', manual: 'book', techreport: 'book', report: 'book', proceedings: 'book',
  article: 'article', periodical: 'article',
  online: 'website', electronic: 'website', www: 'website',
  inbook: 'chapter', incollection: 'chapter', inproceedings: 'chapter', conference: 'chapter',
  phdthesis: 'thesis', mastersthesis: 'thesis', thesis: 'thesis',
};

function fromBib({ type, fields }: BibEntry): Source {
  const get = (...keys: string[]): string => {
    for (const k of keys) {
      const v = fields.get(k);
      if (v?.trim()) return unLatex(v);
    }
    return '';
  };
  const url = (fields.get('url') ?? '').replace(/\\url\s*/g, '').replace(/\\([&%#_~])/g, '$1').replace(/[{}]/g, '').trim();
  const kind: SourceType = BIB_TYPES[type] ?? (type === 'misc' && url ? 'website' : 'book');
  const s = emptySource(kind);
  const date = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?/.exec(get('date'));
  const month = get('month').toLowerCase();
  const monthIndex = MONTH_KEYS.indexOf(month.slice(0, 3));
  s.authors = bibNames(fields.get('author') ?? '');
  s.editors = bibNames(fields.get('editor') ?? '');
  s.title = [get('title'), get('subtitle')].filter(Boolean).join(': ');
  s.container =
    kind === 'article' ? get('journal', 'journaltitle')
    : kind === 'chapter' ? get('booktitle')
    : kind === 'website' ? get('organization', 'howpublished', 'publisher')
    : kind === 'thesis' ? get('organization')
    : '';
  s.publisher = kind === 'thesis' ? get('school', 'institution') : kind === 'website' ? '' : get('publisher', 'institution');
  s.place = get('address', 'location');
  s.year = date?.[1] ?? get('year');
  s.month = date?.[2] ?? (monthIndex >= 0 ? String(monthIndex + 1) : month);
  s.day = date?.[3] ?? get('day');
  s.volume = get('volume');
  s.issue = get('number', 'issue');
  s.pages = cleanPages(get('pages'));
  s.edition = get('edition');
  // il DOI si legge alla lettera, come l'URL: «--» e «~» ne fanno parte
  s.doi = cleanDoi((fields.get('doi') ?? '').replace(/\\([&%#_~$])/g, '$1').replace(/[{}]/g, ''));
  s.url = url;
  s.accessed = get('urldate');
  s.isbn = get('isbn');
  s.thesisType = type === 'mastersthesis' || /master|magistrale|ma\b/i.test(get('type')) ? 'master' : 'phd';
  return normalize(s);
}

// --- BibTeX: scrittura -----------------------------------------------------------------------------------------------

const texEscape = (s: string): string => s.replace(/[\\{}]/g, (c) => (c === '\\' ? '\\textbackslash{}' : `\\${c}`)).replace(/[&%$#_]/g, '\\$&');

const texNames = (names: Name[]): string => names.map((n) => (n.org ? `{${texEscape(n.family)}}` : texEscape([n.family, n.suffix, n.given].filter(Boolean).join(', ')))).join(' and ');

const ascii = (s: string): string => s.normalize('NFD').replace(/[^A-Za-z0-9]/g, '');

function bibKey(s: Source, used: Set<string>): string {
  const who = (s.authors[0] ?? s.editors[0])?.family ?? '';
  const word = s.title.split(/\s+/).find((w) => ascii(w).length > 3) ?? s.title.split(/\s+/)[0] ?? '';
  const base = (ascii(who) + ascii(s.year) + ascii(word)).toLowerCase() || 'voce';
  let key = base;
  for (let n = 1; used.has(key); n++) key = `${base}${n < 26 ? String.fromCharCode(97 + n) : n}`;
  used.add(key);
  return key;
}

export function toBibtex(sources: readonly Source[]): string {
  const used = new Set<string>();
  return sources
    .map((source) => {
      const s = normalize(source);
      const type = { book: 'book', article: 'article', website: 'online', chapter: 'incollection', thesis: s.thesisType === 'phd' ? 'phdthesis' : 'mastersthesis' }[s.type];
      const fields: [string, string][] = [
        ['author', texNames(s.authors)],
        ['editor', texNames(s.editors)],
        ['title', texEscape(s.title)],
        [s.type === 'article' ? 'journal' : s.type === 'chapter' ? 'booktitle' : 'organization', texEscape(s.container)],
        [s.type === 'thesis' ? 'school' : 'publisher', texEscape(s.publisher)],
        ['address', texEscape(s.place)],
        ['year', texEscape(s.year)],
        ['month', s.month],
        ['day', s.day],
        ['volume', texEscape(s.volume)],
        ['number', texEscape(s.issue)],
        ['pages', texEscape(s.pages).replace(/-/g, '--')],
        ['edition', texEscape(s.edition)],
        // DOI e URL si scrivono alla lettera, come li leggono i pacchetti url e doi
        ['doi', s.doi.replace(/[{}]/g, '')],
        ['url', s.url.replace(/[{}]/g, '')],
        ['urldate', s.accessed],
        ['isbn', texEscape(s.isbn)],
      ];
      const body = fields.filter(([, v]) => v).map(([k, v]) => `  ${k} = {${v}},`).join('\n');
      return `@${type}{${bibKey(s, used)},\n${body}\n}\n`;
    })
    .join('\n');
}

// --- RIS -------------------------------------------------------------------------------------------------------------

const RIS_TYPE: Record<SourceType, string> = { book: 'BOOK', article: 'JOUR', website: 'ELEC', chapter: 'CHAP', thesis: 'THES' };
const RIS_KIND: Record<string, SourceType> = {
  BOOK: 'book', EBOOK: 'book', RPRT: 'book', JOUR: 'article', EJOUR: 'article', JFULL: 'article', MGZN: 'article', NEWS: 'article',
  ELEC: 'website', WEB: 'website', BLOG: 'website', CHAP: 'chapter', ECHAP: 'chapter', CPAPER: 'chapter', CONF: 'chapter', THES: 'thesis',
};

export function toRis(sources: readonly Source[]): string {
  return sources
    .map((source) => {
      const s = normalize(source);
      const [sp, ...ep] = s.pages.split('-');
      const rows: [string, string][] = [
        ['TY', RIS_TYPE[s.type]],
        ...s.authors.map((n): [string, string] => ['AU', risName(n)]),
        ...s.editors.map((n): [string, string] => [s.type === 'book' ? 'ED' : 'A2', risName(n)]),
        ['TI', s.title],
        ['T2', s.container],
        ['PB', s.publisher],
        ['CY', s.place],
        ['PY', s.year],
        ['DA', s.month ? [s.year, s.month.padStart(2, '0'), s.day.padStart(s.day ? 2 : 0, '0'), ''].join('/') : ''],
        ['VL', s.volume],
        ['IS', s.issue],
        ['SP', sp],
        ['EP', ep.join('-')],
        ['ET', s.edition],
        ['DO', s.doi],
        ['UR', s.url],
        ['Y2', s.accessed.replace(/-/g, '/')],
        ['SN', s.isbn],
        ['M3', s.type === 'thesis' ? (s.thesisType === 'phd' ? 'PhD thesis' : 'Master’s thesis') : ''],
      ];
      return [...rows.filter(([, v]) => v).map(([k, v]) => `${k}  - ${v}`), 'ER  - '].join('\r\n') + '\r\n';
    })
    .join('\r\n');
}

/** RIS vuole «Cognome, Nome, Suffisso»; gli enti terminano con una virgola. */
const risName = (n: Name): string => (n.org ? `${n.family},` : [n.family, n.given, n.suffix].filter(Boolean).join(', '));

function fromRisName(raw: string): Name | null {
  if (/^[^,]+,$/.test(raw)) return { family: raw.slice(0, -1).trim(), given: '', org: true };
  const [family, given = '', suffix] = raw.split(',').map((p) => p.trim());
  if (!raw.includes(',')) return parseName(raw);
  return family ? { family, given, ...(suffix ? { suffix } : {}) } : null;
}

export function readRis(text: string): Source[] {
  const out: Source[] = [];
  let tags: [string, string][] | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9]) {1,2}-(?: (.*))?$/.exec(line.replace(/^\uFEFF/, ''));
    if (!m) {
      // riga di continuazione
      if (tags?.length && line.trim()) tags[tags.length - 1][1] += ` ${line.trim()}`;
      continue;
    }
    const [, tag, value = ''] = m;
    if (tag === 'TY') tags = [['TY', value.trim()]];
    else if (tag === 'ER') {
      if (tags) out.push(fromRis(tags));
      tags = null;
      if (out.length > MAX_ENTRIES) return out;
    } else tags?.push([tag, value.trim()]);
  }
  if (tags && tags.length > 1) out.push(fromRis(tags));
  return out;
}

function fromRis(tags: [string, string][]): Source {
  const all = (...keys: string[]) => tags.filter(([k, v]) => keys.includes(k) && v).map(([, v]) => v);
  const get = (...keys: string[]): string => {
    for (const k of keys) {
      const v = all(k)[0];
      if (v) return v;
    }
    return '';
  };
  const kind = RIS_KIND[get('TY')] ?? 'book';
  const s = emptySource(kind);
  const names = (list: string[]) => list.map(fromRisName).filter((n): n is Name => n !== null);
  const [y = '', mo = '', d = ''] = get('DA', 'PY', 'Y1').split('/');
  s.authors = names(all('AU', 'A1'));
  s.editors = names(all('ED', 'A2'));
  s.title = get('TI', 'T1', 'BT', 'CT');
  s.container = kind === 'book' ? '' : get('T2', 'JO', 'JF', 'JA', 'BT');
  if (s.container === s.title) s.container = '';
  s.publisher = get('PB');
  s.place = get('CY', 'PP');
  s.year = (get('PY', 'Y1') || y).split(/[/-]/)[0];
  if (/^\d{4}$/.test(y)) {
    s.month = mo;
    s.day = d;
  }
  s.volume = get('VL');
  s.issue = get('IS');
  s.pages = cleanPages([get('SP'), get('EP')].filter(Boolean).join('-'));
  s.edition = get('ET');
  s.doi = cleanDoi(get('DO'));
  s.url = get('UR', 'L2');
  s.accessed = get('Y2').replace(/\//g, '-').slice(0, 10);
  s.isbn = get('SN');
  s.thesisType = /master|magistrale/i.test(get('M3')) ? 'master' : 'phd';
  return normalize(s);
}

/** Riconosce il formato (RIS o BibTeX) e legge le voci. */
export function importText(text: string): Imported {
  const input = text.slice(0, MAX_IMPORT);
  const found = /^\uFEFF?TY {1,2}- /m.test(input) ? readRis(input) : readBibtex(input).map(fromBib);
  const sources = found.filter((s) => s.title || s.authors.length);
  return { sources: sources.slice(0, MAX_ENTRIES), truncated: sources.length > MAX_ENTRIES || text.length > MAX_IMPORT };
}
