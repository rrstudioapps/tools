// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Stili di citazione: APA 7, MLA 9, Chicago 17 (note e bibliografia, voce di bibliografia), ISO 690. */
import { normalize, type Name, type Source } from './source';

export type StyleId = 'apa' | 'mla' | 'chicago' | 'iso';
export const STYLE_IDS: readonly StyleId[] = ['apa', 'mla', 'chicago', 'iso'];
/** Lingua delle parole fisse: vale solo per ISO 690, gli altri stili sono definiti in inglese. */
export type CiteLang = 'it' | 'en';

/** Tratto di testo; `i` = corsivo. */
export interface Run {
  t: string;
  i?: boolean;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MONTHS_MLA = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];

/** Costruisce la voce a tratti, senza punteggiatura doppia. */
class Line {
  readonly runs: Run[] = [];
  private get text(): string {
    return this.runs.map((r) => r.t).join('');
  }
  add(t: string, i = false): this {
    if (!t) return this;
    const last = this.runs.at(-1);
    if (last && !!last.i === i) last.t += t;
    else this.runs.push(i ? { t, i } : { t });
    return this;
  }
  /** Chiude un elemento con il punto (se non c'è già un segno di fine) e uno spazio. */
  stop(): this {
    // niente da chiudere: nessun testo, o elemento vuoto dopo uno già chiuso
    if (!this.runs.length || this.text.endsWith(' ')) return this;
    const s = this.text;
    if (!/[.?!]["”]?$/.test(s)) this.add('.');
    return this.add(' ');
  }
  done(): Run[] {
    const last = this.runs.at(-1);
    if (last) last.t = last.t.trimEnd();
    return this.runs.filter((r) => r.t);
  }
}

/** Titolo fra virgolette con il punto dentro (MLA e Chicago). */
const quoted = (title: string): string => `“${title}${/[.?!]$/.test(title) ? '' : '.'}”`;

/** «Jean-Paul Marie» → «J.-P. M.». */
export function initials(given: string): string {
  return given
    .split(/[\s.]+/)
    .filter(Boolean)
    .map((w) => w.split('-').filter(Boolean).map((p) => `${[...p][0].toUpperCase()}.`).join('-'))
    .join(' ');
}

const inverted = (n: Name, given = n.given): string => [n.family, given, n.suffix].filter(Boolean).join(', ');
const direct = (n: Name): string => [n.given, n.family].filter(Boolean).join(' ') + (n.suffix ? ` ${n.suffix}` : '');

/** «a», «a and b», «a, b, and c». */
function series(items: string[], and: string, serialTwo = false): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]}${serialTwo ? ',' : ''} ${and} ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, ${and} ${items.at(-1)}`;
}

const hasDate = (s: Source) => s.year !== '';
const doiUrl = (s: Source): string => (s.doi ? `https://doi.org/${s.doi}` : s.url);
const enDash = (p: string): string => p.replace(/-/g, '–');

function ordinal(edition: string): string {
  if (!/^\d+$/.test(edition)) return edition.replace(/\s*(ed\.?|edition)$/i, '');
  const n = Number(edition);
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${tail}`;
}
/** Negli stili anglosassoni la prima edizione non si indica. */
const laterEdition = (s: Source): string => (s.edition && s.edition !== '1' ? `${ordinal(s.edition)} ed.` : '');

function dateParts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}
/** «January 7, 2020». */
function usDate(y: string | number, m: string | number, d: string | number): string {
  const month = MONTHS[Number(m) - 1];
  if (!month) return String(y);
  return d ? `${month} ${d}, ${y}` : `${month} ${y}`;
}
/** «7 Jan. 2020». */
function mlaDate(y: string | number, m: string | number, d: string | number): string {
  const month = MONTHS_MLA[Number(m) - 1];
  return [month && d ? String(d) : '', month ?? '', String(y)].filter(Boolean).join(' ');
}

// --- APA 7 -----------------------------------------------------------------------------------------------------------

const apaName = (n: Name): string => (n.org ? n.family : inverted(n, initials(n.given)));
const apaEditor = (n: Name): string => (n.org ? n.family : [initials(n.given), n.family].filter(Boolean).join(' ') + (n.suffix ? ` ${n.suffix}` : ''));

export function apaAuthors(names: Name[]): string {
  const list = names.map(apaName);
  if (list.length > 20) return `${list.slice(0, 19).join(', ')}, . . . ${list.at(-1)}`;
  return series(list, '&', true);
}

function apa(s: Source): Run[] {
  const l = new Line();
  const editorsLead = !s.authors.length && s.editors.length > 0 && s.type === 'book';
  const who = s.authors.length ? apaAuthors(s.authors) : editorsLead ? `${apaAuthors(s.editors)} (${s.editors.length > 1 ? 'Eds.' : 'Ed.'})` : '';
  const month = MONTHS[Number(s.month) - 1];
  const full = s.type === 'website' && month;
  const date = !hasDate(s) ? '(n.d.).' : full ? `(${s.year}, ${month}${s.day ? ` ${s.day}` : ''}).` : `(${s.year}).`;
  const standalone = s.type === 'book' || s.type === 'website' || s.type === 'thesis';
  const title = () => {
    l.add(s.title, standalone);
    const eds = s.type === 'book' && !editorsLead && s.editors.length ? `${series(s.editors.map(apaEditor), '&')}, ${s.editors.length > 1 ? 'Eds.' : 'Ed.'}` : '';
    const extra = [laterEdition(s), s.type === 'book' && s.volume ? `Vol. ${s.volume}` : ''].filter(Boolean).join(', ');
    const paren = [eds, extra].filter(Boolean).join('; ');
    if (standalone && paren) l.add(` (${paren})`);
    if (s.type === 'thesis') l.add(` [${s.thesisType === 'phd' ? 'Doctoral dissertation' : 'Master’s thesis'}${s.publisher ? `, ${s.publisher}` : ''}]`);
    l.stop();
  };
  // senza autore il titolo apre la voce, prima della data
  if (who) {
    l.add(who).stop().add(`${date} `);
    title();
  } else {
    title();
    l.add(`${date} `);
  }
  if (s.type === 'article') {
    l.add(s.container, true);
    if (s.volume) l.add(s.container ? ', ' : '').add(s.volume, true);
    if (s.issue) l.add(`(${s.issue})`);
    if (s.pages) l.add(`, ${enDash(s.pages)}`);
    l.stop();
  } else if (s.type === 'chapter') {
    l.add('In ');
    if (s.editors.length) l.add(`${series(s.editors.map(apaEditor), '&')} (${s.editors.length > 1 ? 'Eds.' : 'Ed.'}), `);
    l.add(s.container, true);
    const extra = [laterEdition(s), s.volume ? `Vol. ${s.volume}` : '', s.pages ? `${s.pages.includes('-') ? 'pp.' : 'p.'} ${enDash(s.pages)}` : ''];
    const inside = extra.filter(Boolean).join(', ');
    if (inside) l.add(` (${inside})`);
    l.stop().add(s.publisher).stop();
  } else if (s.type === 'book') {
    l.add(s.publisher).stop();
  } else {
    // sito e tesi: il nome del sito si omette se coincide con l'autore
    const site = s.authors.length === 1 && s.authors[0].org && s.authors[0].family === s.container ? '' : s.container;
    l.add(site).stop();
  }
  const link = doiUrl(s);
  if (link) {
    if (s.type === 'website' && !hasDate(s) && s.accessed) {
      const a = dateParts(s.accessed);
      l.add(`Retrieved ${usDate(a.y, a.m, a.d)}, from `);
    }
    l.add(link);
  }
  return l.done();
}

// --- MLA 9 -----------------------------------------------------------------------------------------------------------

function mlaAuthors(names: Name[]): string {
  const [a, b] = names;
  if (!a) return '';
  const first = a.org ? a.family : inverted(a);
  if (names.length === 1) return first;
  if (names.length === 2) return `${first}, and ${b.org ? b.family : direct(b)}`;
  return `${first}, et al`;
}

function mlaEditors(names: Name[]): string {
  return names.length > 2 ? `${direct(names[0])} et al.` : series(names.map(direct), 'and');
}

function mla(s: Source): Run[] {
  const l = new Line();
  const editorsLead = !s.authors.length && s.editors.length > 0 && s.type === 'book';
  if (s.authors.length) l.add(mlaAuthors(s.authors)).stop();
  else if (editorsLead) l.add(`${mlaAuthors(s.editors)}, ${s.editors.length > 1 ? 'editors' : 'editor'}`).stop();
  const inContainer = s.type === 'article' || s.type === 'chapter' || s.type === 'website';
  if (inContainer) {
    if (s.title) l.add(quoted(s.title)).add(' ');
  } else l.add(s.title, true).stop();

  const bits: Run[] = [];
  const push = (t: string, i = false) => {
    if (t) bits.push({ t, i });
  };
  if (s.type === 'thesis') {
    l.add(s.year).stop();
    push(s.publisher);
    push(s.thesisType === 'phd' ? 'PhD dissertation' : 'Master’s thesis');
  } else {
    if (inContainer) push(s.container, true);
    if (s.type === 'chapter' && s.editors.length) push(`edited by ${mlaEditors(s.editors)}`);
    if (s.type === 'book' && !editorsLead && s.editors.length) push(`edited by ${mlaEditors(s.editors)}`);
    push(laterEdition(s));
    if (s.volume) push(`vol. ${s.volume}`);
    if (s.issue) push(`no. ${s.issue}`);
    if (s.type === 'book' || s.type === 'chapter') push(s.publisher);
    push(hasDate(s) ? mlaDate(s.year, s.type === 'book' || s.type === 'chapter' ? '' : s.month, s.day) : '');
    if (s.pages) push(`${s.pages.includes('-') ? 'pp.' : 'p.'} ${s.pages}`);
  }
  push(s.doi ? doiUrl(s) : s.url.replace(/^https?:\/\//i, ''));
  bits.forEach((b, n) => {
    if (n) l.add(', ');
    l.add(b.t, b.i);
  });
  if (bits.length) l.stop();
  if (s.accessed && s.url && !s.doi) {
    const a = dateParts(s.accessed);
    l.add(`Accessed ${mlaDate(a.y, a.m, a.d)}`).stop();
  }
  return l.done();
}

// --- Chicago 17 ------------------------------------------------------------------------------------------------------

function chicagoAuthors(names: Name[]): string {
  const list = names.map((n, i) => (n.org ? n.family : i === 0 ? inverted(n) : direct(n)));
  if (list.length > 10) return `${list.slice(0, 7).join(', ')}, et al`;
  // con due nomi la virgola resta: il primo è invertito
  return series(list, 'and', true);
}

function chicago(s: Source): Run[] {
  const l = new Line();
  const editorsLead = !s.authors.length && s.editors.length > 0 && s.type === 'book';
  if (s.authors.length) l.add(chicagoAuthors(s.authors)).stop();
  else if (editorsLead) l.add(`${chicagoAuthors(s.editors)}, ${s.editors.length > 1 ? 'eds' : 'ed'}`).stop();

  const edited = () => (s.editors.length ? series(s.editors.map(direct), 'and') : '');
  const imprint = () => [s.place && s.publisher ? `${s.place}: ${s.publisher}` : s.publisher || s.place, s.year].filter(Boolean).join(', ');

  if (s.type === 'book') {
    l.add(s.title, true).stop();
    if (!editorsLead && s.editors.length) l.add(`Edited by ${edited()}`).stop();
    l.add(laterEdition(s)).stop();
    if (s.volume) l.add(`Vol. ${s.volume}`).stop();
    l.add(imprint()).stop();
  } else {
    if (s.title) l.add(quoted(s.title)).add(' ');
    if (s.type === 'article') {
      l.add(s.container, true);
      if (s.volume) l.add(` ${s.volume}`);
      if (s.issue) l.add(`, no. ${s.issue}`);
      const month = MONTHS[Number(s.month) - 1];
      if (hasDate(s)) l.add(` (${month ? `${month} ` : ''}${s.year})`);
      if (s.pages) l.add(`: ${enDash(s.pages)}`);
      l.stop();
    } else if (s.type === 'chapter') {
      l.add('In ').add(s.container, true);
      if (s.editors.length) l.add(`, edited by ${edited()}`);
      if (s.pages) l.add(`, ${enDash(s.pages)}`);
      l.stop().add(laterEdition(s)).stop().add(imprint()).stop();
    } else if (s.type === 'thesis') {
      const kind = s.thesisType === 'phd' ? 'PhD diss.' : 'Master’s thesis';
      l.add([kind, s.publisher, s.year].filter(Boolean).join(', ')).stop();
    } else {
      l.add(s.container).stop();
      if (hasDate(s)) l.add(usDate(s.year, s.month, s.day)).stop();
      else if (s.accessed) {
        const a = dateParts(s.accessed);
        l.add(`Accessed ${usDate(a.y, a.m, a.d)}`).stop();
      }
    }
  }
  const link = doiUrl(s);
  if (link) l.add(link).stop();
  return l.done();
}

// --- ISO 690 ---------------------------------------------------------------------------------------------------------

const ISO_WORDS = {
  en: { in: 'In', online: '[online]', viewed: 'viewed', from: 'Available from', phd: 'Doctoral thesis', master: 'Master’s thesis', eds: 'ed.', and: 'and' },
  it: { in: 'In', online: '[online]', viewed: 'consultato il', from: 'Disponibile su', phd: 'Tesi di dottorato', master: 'Tesi di laurea magistrale', eds: 'a cura di', and: 'e' },
} as const;

const isoName = (n: Name): string => (n.org ? n.family : [n.family.toLocaleUpperCase(), n.given, n.suffix].filter(Boolean).join(', '));

function isoNames(names: Name[], and: string): string {
  if (names.length > 3) return `${isoName(names[0])}, et al`;
  return names.length === 3
    ? `${isoName(names[0])}; ${isoName(names[1])} ${and} ${isoName(names[2])}`
    : names.map(isoName).join(` ${and} `);
}

function iso(s: Source, lang: CiteLang): Run[] {
  const w = ISO_WORDS[lang];
  const l = new Line();
  const online = s.url !== '' || s.type === 'website';
  const editorsLead = !s.authors.length && s.editors.length > 0 && s.type === 'book';
  const editorMark = (n: string) => (lang === 'it' ? `${n} (${w.eds})` : `${n}, ${w.eds}`);
  if (s.authors.length) l.add(isoNames(s.authors, w.and)).stop();
  else if (editorsLead) l.add(editorMark(isoNames(s.editors, w.and))).stop();

  const imprint = [s.place && s.publisher ? `${s.place}: ${s.publisher}` : s.publisher || s.place, s.year].filter(Boolean).join(', ');
  const pages = s.pages ? `${s.pages.includes('-') ? 'pp.' : 'p.'} ${enDash(s.pages)}` : '';
  const medium = () => (online ? ` ${w.online}` : '');

  if (s.type === 'article') {
    l.add(s.title).stop().add(s.container, true).add(medium());
    const month = (lang === 'it' ? MONTHS_IT : MONTHS)[Number(s.month) - 1];
    const date = [month, s.year].filter(Boolean).join(' ');
    const rest = [date, s.volume ? `vol. ${s.volume}` : '', s.issue ? `${lang === 'it' ? 'n.' : 'no.'} ${s.issue}` : '', pages];
    for (const r of rest.filter(Boolean)) l.add(`, ${r}`);
    l.stop();
  } else if (s.type === 'chapter') {
    l.add(s.title).stop().add(`${w.in}: `);
    if (s.editors.length) l.add(editorMark(isoNames(s.editors, w.and))).stop();
    l.add(s.container, true).add(medium()).stop().add(laterIso(s)).stop();
    l.add([imprint, s.volume ? `vol. ${s.volume}` : '', pages].filter(Boolean).join(', ')).stop();
  } else {
    l.add(s.title, true).add(medium()).stop();
    if (s.type === 'book' && !editorsLead && s.editors.length) l.add(editorMark(isoNames(s.editors, w.and))).stop();
    if (s.type === 'thesis') l.add(s.thesisType === 'phd' ? w.phd : w.master).stop();
    if (s.type === 'website') {
      const month = (lang === 'it' ? MONTHS_IT : MONTHS)[Number(s.month) - 1];
      const date = [month && s.day, month, s.year].filter(Boolean).join(' ');
      l.add([s.container, date].filter(Boolean).join(', ')).stop();
    } else {
      l.add(laterIso(s)).stop();
      if (s.type === 'book' && s.volume) l.add(`Vol. ${s.volume}`).stop();
      l.add(imprint).stop();
    }
  }
  if (online && s.accessed) {
    const a = dateParts(s.accessed);
    l.add(`[${w.viewed} ${a.d} ${(lang === 'it' ? MONTHS_IT : MONTHS)[a.m - 1] ?? a.m} ${a.y}]`).stop();
  }
  if (s.isbn && (s.type === 'book' || s.type === 'chapter')) l.add(`ISBN ${s.isbn}`).stop();
  if (s.doi) l.add(`DOI: ${s.doi}`).stop();
  if (s.url) l.add(`${w.from}: ${s.url}`);
  return l.done();
}

/** In ISO 690 l'edizione si riporta come sul frontespizio, anche la prima. */
const laterIso = (s: Source): string => (s.edition ? `${ordinal(s.edition)} ed.` : '');

// ---------------------------------------------------------------------------------------------------------------------

export function format(source: Source, style: StyleId, lang: CiteLang = 'en'): Run[] {
  const s = normalize(source);
  switch (style) {
    case 'apa':
      return apa(s);
    case 'mla':
      return mla(s);
    case 'chicago':
      return chicago(s);
    case 'iso':
      return iso(s, lang);
  }
}

export const plain = (runs: Run[]): string => runs.map((r) => r.t).join('');

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** HTML per gli appunti (conserva i corsivi); tutto il testo dell'utente è convertito in entità. */
export const toHtml = (entries: Run[][]): string =>
  entries.map((runs) => `<p>${runs.map((r) => (r.i ? `<i>${escapeHtml(r.t)}</i>` : escapeHtml(r.t))).join('')}</p>`).join('');

/** Chiave di ordinamento della bibliografia: autore (o curatore, o titolo), poi anno, poi titolo. */
export function sortSources(sources: readonly Source[]): Source[] {
  const names = (s: Source) => (s.authors.length ? s.authors : s.type === 'book' ? s.editors : []);
  const title = (s: Source) => s.title.replace(/^(the|a|an|il|lo|la|i|gli|le|un|uno|una)\s+|^(l|un)['’]/i, '');
  const who = (s: Source) => names(s).map((n) => `${n.family} ${n.given}`).join(' ') || title(s);
  const cmp = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });
  return [...sources].sort((a, b) => cmp(who(a), who(b)) || cmp(a.year, b.year) || cmp(title(a), title(b)));
}
