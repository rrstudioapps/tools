// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Ricerca nei dati di riferimento HTTP (codici di stato, tipi MIME, intestazioni, metodi). Logica pura.
import { HTTP_HEADERS, type HttpHeader } from './http-reference.data-headers';
import { HTTP_METHODS, type HttpMethod } from './http-reference.data-methods';
import { MIME_TYPES, type MimeType } from './http-reference.data-mime';
import { STATUS_CODES, type StatusCode } from './http-reference.data-status';

export { HTTP_HEADERS, HTTP_METHODS, MIME_TYPES, STATUS_CODES };
export type { HttpHeader, HttpMethod, MimeType, StatusCode };

/** Minuscolo e senza accenti, per cercare «e» anche per «è». */
export const normalize = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Parole della ricerca (separate da spazi); tutte devono comparire. */
export const tokenize = (q: string): string[] => normalize(q).split(/\s+/).filter(Boolean);

export interface Searchable<T> {
  item: T;
  hay: string;
}

const index = <T>(items: readonly T[], text: (t: T) => string): Searchable<T>[] => items.map((item) => ({ item, hay: normalize(text(item)) }));

/** Codici che mandano il client a un altro indirizzo: chi cerca «redirect» li vuole tutti, anche se la parola non è nel testo. */
const REDIRECTS: readonly number[] = [301, 302, 303, 307, 308];
const statusIndex = index(STATUS_CODES, (s) => `${REDIRECTS.includes(s.code) ? 'redirect reindirizzamento ' : ''}${s.code} ${s.name} ${s.rfc} ${s.meaning.it} ${s.meaning.en} ${s.use.it} ${s.use.en}`);
const mimeIndex = index(MIME_TYPES, (m) => `${m.type} ${m.ext.join(' ')} ${m.desc.it} ${m.desc.en}`);
const headerIndex = index(HTTP_HEADERS, (h) => `${h.name} ${h.kind} ${h.example} ${h.desc.it} ${h.desc.en}`);
const methodIndex = index(
  HTTP_METHODS,
  (m) => `${m.name} ${m.rfc} ${m.meaning.it} ${m.meaning.en} ${m.safe ? 'safe sicuro' : ''} ${m.idempotent ? 'idempotent idempotente' : ''}`,
);

export function searchStatus(query: string): StatusCode[] {
  const terms = tokenize(query);
  return statusIndex
    .filter(({ item, hay }) =>
      terms.every((t) => {
        if (/^[1-5]xx$/.test(t)) return String(item.code).startsWith(t[0]);
        if (/^\d+$/.test(t)) return String(item.code).startsWith(t) || (t.length >= 4 && hay.includes(t));
        return hay.includes(t);
      }),
    )
    .map((x) => x.item);
}

/** Estensione senza punto e in minuscolo («.PNG» → «png»). */
export const cleanExtension = (s: string): string => s.trim().replace(/^\*?\./, '').toLowerCase();
/** Tipo MIME senza parametri e in minuscolo («Text/HTML; charset=utf-8» → «text/html»). */
export const cleanMime = (s: string): string => s.split(';')[0].trim().toLowerCase();

/** Ordina prima le corrispondenze esatte (estensione o tipo), poi quelle che cominciano con il termine. */
function rank<T>(rows: Searchable<T>[], keys: (t: T) => string[], terms: string[]): T[] {
  const score = (item: T): number => {
    const ks = keys(item);
    if (terms.some((t) => ks.includes(t))) return 0;
    if (terms.some((t) => ks.some((k) => k.startsWith(t)))) return 1;
    return 2;
  };
  return rows
    .map((r, i) => ({ r, i, s: score(r.item) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.r.item);
}

export function searchMime(query: string): MimeType[] {
  // un Content-Type incollato con i parametri («text/html; charset=utf-8») vale come il solo tipo
  const q = /^\s*[\w.+-]+\/[\w.+-]+\s*;/.test(query) ? cleanMime(query) : query;
  const terms = tokenize(q).map(cleanExtension);
  const rows = mimeIndex.filter(({ hay }) => terms.every((t) => hay.includes(t)));
  return rank(rows, (m) => [m.type, ...m.ext], terms);
}

export function searchHeaders(query: string): HttpHeader[] {
  const terms = tokenize(query);
  const rows = headerIndex.filter(({ hay }) => terms.every((t) => hay.includes(t)));
  return rank(rows, (h) => [normalize(h.name)], terms);
}

export function searchMethods(query: string): HttpMethod[] {
  const terms = tokenize(query);
  return methodIndex.filter(({ hay }) => terms.every((t) => hay.includes(t))).map((x) => x.item);
}

/** RFC 6585: queste risposte non vanno mai memorizzate; le 1xx sono provvisorie. */
const NEVER_STORED = [428, 429, 431, 511];

/** Chiave del testo «Cache» per un codice di stato. */
export const statusCacheKey = (s: StatusCode): string =>
  s.cache ? 'htr.cache.yes' : s.code < 200 || NEVER_STORED.includes(s.code) ? 'htr.cache.never' : 'htr.cache.no';

/** Chiave del testo «Cache» per un metodo. */
export const methodCacheKey = (m: HttpMethod): string =>
  m.cacheable === 'yes' ? 'htr.cache.yes' : m.cacheable === 'rare' ? 'htr.cache.rare' : 'htr.cache.never';

export interface SearchResults {
  status: StatusCode[];
  mime: MimeType[];
  headers: HttpHeader[];
  methods: HttpMethod[];
}

export function searchAll(query: string): SearchResults {
  return { status: searchStatus(query), mime: searchMime(query), headers: searchHeaders(query), methods: searchMethods(query) };
}
