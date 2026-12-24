// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Modello di una fonte bibliografica (logica pura). */

export type SourceType = 'book' | 'article' | 'website' | 'chapter' | 'thesis';
export const SOURCE_TYPES: readonly SourceType[] = ['book', 'article', 'website', 'chapter', 'thesis'];
export const MAX_ENTRIES = 200;
export const MAX_NAMES = 100;

/** Persona (family + given) oppure ente (solo family, `org: true`). */
export interface Name {
  family: string;
  given: string;
  suffix?: string;
  org?: boolean;
}

export interface Source {
  type: SourceType;
  authors: Name[];
  editors: Name[];
  title: string;
  /** Rivista, libro che contiene il capitolo, sito, banca dati della tesi. */
  container: string;
  /** Editore o ateneo. */
  publisher: string;
  place: string;
  year: string;
  /** 1-12 oppure vuoto. */
  month: string;
  day: string;
  volume: string;
  issue: string;
  /** Intervallo di pagine, con trattino semplice. */
  pages: string;
  edition: string;
  doi: string;
  url: string;
  /** Data di consultazione, AAAA-MM-GG. */
  accessed: string;
  isbn: string;
  thesisType: 'phd' | 'master';
}

export function emptySource(type: SourceType = 'book'): Source {
  return {
    type, authors: [], editors: [], title: '', container: '', publisher: '', place: '', year: '', month: '', day: '', volume: '',
    issue: '', pages: '', edition: '', doi: '', url: '', accessed: '', isbn: '', thesisType: 'phd',
  };
}

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv)$/i;

/**
 * Un nome: «Cognome, Nome», «Cognome, Jr., Nome», «Nome Cognome» oppure «{Ente}».
 * Le particelle minuscole («van», «de») restano unite al cognome.
 */
export function parseName(raw: string): Name | null {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (s.startsWith('{') && s.endsWith('}')) {
    const org = s.slice(1, -1).replace(/[{}]/g, '').trim();
    return org ? { family: org, given: '', org: true } : null;
  }
  const parts = s.replace(/[{}]/g, '').split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length >= 3) return { family: parts[0], suffix: parts[1], given: parts.slice(2).join(' ') };
  if (parts.length === 2) {
    return SUFFIX.test(parts[1]) ? { ...parseName(parts[0])!, suffix: parts[1] } : { family: parts[0], given: parts[1] };
  }
  const words = parts[0].split(' ');
  if (words.length === 1) return { family: words[0], given: '' };
  let i = words.findIndex((w, n) => n > 0 && /^\p{Ll}/u.test(w));
  if (i < 0) i = words.length - 1;
  return { family: words.slice(i).join(' '), given: words.slice(0, i).join(' ') };
}

/** Un nome per riga (o separati da «;»). */
export function parseNames(text: string): Name[] {
  return text.split(/[\n;]/).map(parseName).filter((n): n is Name => n !== null).slice(0, MAX_NAMES);
}

/** Forma che `parseName` rilegge uguale. */
export function nameToText(n: Name): string {
  if (n.org) return `{${n.family}}`;
  return [n.family, n.suffix, n.given].filter(Boolean).join(', ');
}

export const namesToText = (names: Name[]): string => names.map(nameToText).join('\n');

/** Intervallo di pagine con un solo trattino: «207--217», «207 – 217» → «207-217». */
export const cleanPages = (s: string): string => s.trim().replace(/\s*[-‐‑–—]+\s*/g, '-');

/** Il DOI senza prefissi («https://doi.org/», «doi:»). */
export const cleanDoi = (s: string): string => s.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '');

const trimmed = (n: string, min: number, max: number): string => {
  const v = Number(n);
  return Number.isInteger(v) && v >= min && v <= max ? String(v) : '';
};

/** Spazi e formati regolati: è la forma usata per citare ed esportare. */
export function normalize(s: Source): Source {
  const t = (v: string) => v.replace(/\s+/g, ' ').trim();
  return {
    ...s,
    title: t(s.title),
    container: t(s.container),
    publisher: t(s.publisher),
    place: t(s.place),
    year: t(s.year),
    month: trimmed(s.month, 1, 12),
    day: trimmed(s.day, 1, 31),
    volume: t(s.volume),
    issue: t(s.issue),
    pages: cleanPages(s.pages),
    edition: t(s.edition),
    doi: cleanDoi(s.doi),
    url: s.url.trim(),
    accessed: /^\d{4}-\d{2}-\d{2}$/.test(s.accessed.trim()) ? s.accessed.trim() : '',
    isbn: t(s.isbn),
  };
}
