// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Sostituisce i dati riconoscibili di un testo con segnaposto coerenti e li rimette con la mappa.
 * Logica pura, senza Angular. Il riconoscimento è a schemi: non trova tutto.
 */
import { checkChar } from '../codice-fiscale/codice-fiscale';
import { vatCheckDigit } from '../iban-partita-iva/vat';
import { findAll, type Kind as ExtractKind } from '../text-extractor/text-extractor';

/**
 * In ordine di precedenza: ciò che un tipo ha già preso non viene più visto dai successivi. Le parole vengono dopo
 * indirizzi ed email, altrimenti un nome spezzerebbe «nome@dominio» e il dominio resterebbe in chiaro.
 */
export const KINDS = ['url', 'email', 'iban', 'cf', 'card', 'piva', 'ip', 'date', 'plate', 'word', 'phone'] as const;
export type Kind = (typeof KINDS)[number];

export const MAX_CHARS = 500_000;
export const MAX_WORDS = 200;
export const MAX_ENTRIES = 5000;
const PLACEHOLDER_RE = /\[\p{Lu}+_\d{1,6}\]/gu;

export interface Span {
  start: number;
  end: number;
}

// ---------------------------------------------------------------------------
// Riconoscimento
// ---------------------------------------------------------------------------

const ALNUM = /[\p{L}\p{N}]/u;
const PREFIX = 3;

/** Tutte le posizioni dei valori dati, senza tagliare parole o numeri a metà. A parità di inizio vince il più lungo. */
export function locate(text: string, values: Iterable<string>): Span[] {
  const wanted = new Set(values);
  wanted.delete('');
  // per ogni inizio di 3 caratteri, le lunghezze da provare: costa poco anche con migliaia di valori simili
  const lengths = new Map<string, Set<number>>();
  for (const v of wanted) {
    const head = v.slice(0, PREFIX);
    const set = lengths.get(head);
    if (set) set.add(v.length);
    else lengths.set(head, new Set([v.length]));
  }
  const byHead = new Map([...lengths].map(([head, set]) => [head, [...set].sort((a, b) => b - a)]));
  const headSizes = [...new Set([...byHead.keys()].map((h) => h.length))].sort((a, b) => b - a);
  const glued = (a: string | undefined, b: string | undefined): boolean => a !== undefined && b !== undefined && ALNUM.test(a) && ALNUM.test(b);
  const hit = (i: number): number => {
    for (const size of headSizes) {
      for (const length of byHead.get(text.slice(i, i + size)) ?? []) {
        const v = text.slice(i, i + length);
        if (v.length === length && wanted.has(v) && !glued(text[i - 1], v[0]) && !glued(v[length - 1], text[i + length])) return length;
      }
    }
    return 0;
  };
  const out: Span[] = [];
  for (let i = 0; i < text.length; i++) {
    const length = hit(i);
    if (length > 0) {
      out.push({ start: i, end: i + length });
      i += length - 1;
    }
  }
  return out;
}

function matches(text: string, re: RegExp, valid: (value: string) => boolean = () => true): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(re)) if (valid(m[0])) out.push({ start: m.index, end: m.index + m[0].length });
  return out;
}

export function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

/** Carte: 13-19 cifre (a gruppi separati da spazio o trattino) che superano il controllo di Luhn. */
function findCards(text: string): Span[] {
  const out: Span[] = [];
  for (const run of text.matchAll(/\d+(?:[ -]\d+)*/g)) {
    const groups = [...run[0].matchAll(/\d+/g)].map((g) => ({ digits: g[0], start: run.index + g.index }));
    for (let i = 0; i < groups.length; i++) {
      let digits = '';
      let last = -1;
      // la sequenza valida più lunga che comincia da questo gruppo (una data può seguire la carta)
      for (let j = i; j < groups.length && digits.length + groups[j].digits.length <= 19; j++) {
        digits += groups[j].digits;
        if (digits.length >= 13 && /[1-9]/.test(digits) && luhn(digits)) last = j;
      }
      if (last < 0) continue;
      const start = groups[i].start;
      const end = groups[last].start + groups[last].digits.length;
      if (ALNUM.test(text[start - 1] ?? '') || ALNUM.test(text[end] ?? '')) continue;
      out.push({ start, end });
      i = last;
    }
  }
  return out;
}

/** 16 caratteri con la struttura del codice fiscale (omocodie comprese) e il carattere di controllo giusto. */
const CF_RE =
  /(?<![A-Za-z0-9])[A-Za-z]{6}[0-9LMNP-Vlmnp-v]{2}[A-Za-z][0-9LMNP-Vlmnp-v]{2}[A-Za-z][0-9LMNP-Vlmnp-v]{3}[A-Za-z](?![A-Za-z0-9])/g;
const validCf = (v: string): boolean => checkChar(v.toUpperCase().slice(0, 15)) === v.toUpperCase()[15];

const PIVA_RE = /(?<![A-Za-z0-9])(?:IT ?)?\d{11}(?![A-Za-z0-9])/g;
const validPiva = (v: string): boolean => {
  const d = v.slice(-11);
  return d !== '00000000000' && vatCheckDigit(d.slice(0, 10)) === Number(d[10]);
};

/** Targhe italiane: auto dal 1994 (AB 123 CD, senza I O Q U) e moto (AB 12345). Solo maiuscole. */
const PLATE_RE = /(?<![A-Za-z0-9])(?:[A-HJ-NPR-TV-Z]{2} ?\d{3} ?[A-HJ-NPR-TV-Z]{2}|[A-HJ-NPR-TV-Z]{2} ?\d{5})(?![A-Za-z0-9])/g;

const MONTHS =
  'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|january|february|march|april|may|june|july|august|september|october|november|december';
/** Date che text-extractor non copre: anno a due cifre e mese scritto. */
const MORE_DATES_RE = new RegExp(
  `(?<![\\p{L}\\p{N}/.-])(?:(?:0?[1-9]|[12]\\d|3[01])([/.-])(?:0?[1-9]|1[0-2])\\1\\d{2}(?![\\p{N}/.-]?\\p{N})` +
    `|(?:[12]\\d|3[01]|0?[1-9])(?:°|º|st|nd|rd|th)? (?:${MONTHS})(?: \\d{4})?(?![\\p{L}\\p{N}])` +
    `|(?:${MONTHS}) (?:[12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?(?:,? \\d{4})?(?![\\p{L}\\p{N}]))`,
  'giu',
);

/** Parole e nomi indicati dall'utente (uno per riga o separati da virgole). */
export function parseWords(raw: string): string[] {
  return [...new Set(raw.split(/[\n,;]/).map((w) => w.trim()).filter((w) => w !== ''))];
}

function findWords(text: string, words: readonly string[]): Span[] {
  if (words.length === 0) return [];
  const alternatives = [...words]
    .slice(0, MAX_WORDS)
    .sort((a, b) => b.length - a.length)
    .map((w) => w.split(/\s+/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return matches(text, re);
}

const fromExtractor = (text: string, ...kinds: ExtractKind[]): Span[] => locate(text, kinds.flatMap((k) => findAll(text, k)));

function detect(kind: Kind, text: string, words: readonly string[]): Span[] {
  switch (kind) {
    case 'word':
      return findWords(text, words);
    case 'url':
    case 'email':
    case 'iban':
    case 'phone':
      return fromExtractor(text, kind);
    case 'ip':
      return fromExtractor(text, 'ipv4', 'ipv6');
    case 'date':
      // due passate, così le date trovate in entrambi i modi non si sovrappongono
      return [...fromExtractor(text, 'date'), ...matches(mask(text, fromExtractor(text, 'date')), MORE_DATES_RE)];
    case 'cf':
      return matches(text, CF_RE, validCf);
    case 'card':
      return findCards(text);
    case 'piva':
      return matches(text, PIVA_RE, validPiva);
    case 'plate':
      return matches(text, PLATE_RE);
  }
}

/** Copre le parti già prese con «|», che nessuno schema attraversa; le posizioni non cambiano. */
function mask(text: string, spans: readonly Span[]): string {
  let out = '';
  let from = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    out += text.slice(from, s.start) + '|'.repeat(s.end - s.start);
    from = s.end;
  }
  return out + text.slice(from);
}

// ---------------------------------------------------------------------------
// Sostituzione
// ---------------------------------------------------------------------------

export interface Entry {
  placeholder: string;
  value: string;
  kind: Kind;
  count: number;
  /** L'utente ha chiesto di lasciare il valore com'è. */
  kept: boolean;
}

export interface Options {
  kinds: readonly Kind[];
  words: readonly string[];
  /** Nome del segnaposto per tipo, di sole lettere maiuscole. */
  tags: Readonly<Record<Kind, string>>;
  /** Valori da non sostituire. */
  keep?: ReadonlySet<string>;
}

export interface Result {
  text: string;
  entries: Entry[];
  /** Oltre {@link MAX_ENTRIES} valori diversi il testo non viene prodotto. */
  tooMany: boolean;
}

export function anonymize(input: string, options: Options): Result {
  let masked = input;
  const found: (Span & { kind: Kind })[] = [];
  for (const kind of KINDS) {
    if (kind !== 'word' && !options.kinds.includes(kind)) continue;
    const spans = detect(kind, masked, options.words);
    if (spans.length === 0) continue;
    for (const s of spans) found.push({ ...s, kind });
    masked = mask(masked, spans);
  }
  found.sort((a, b) => a.start - b.start);

  const byValue = new Map<string, Entry>();
  const next = new Map<Kind, number>();
  let text = '';
  let from = 0;
  // un segnaposto già presente nel testo non va riusato, altrimenti il ripristino lo cambierebbe
  const taken = new Set(input.match(PLACEHOLDER_RE));
  for (const f of found) {
    const value = input.slice(f.start, f.end);
    let entry = byValue.get(value);
    if (!entry) {
      if (byValue.size >= MAX_ENTRIES) return { text: '', entries: [], tooMany: true };
      let n = next.get(f.kind) ?? 0;
      let placeholder: string;
      do placeholder = `[${options.tags[f.kind]}_${++n}]`;
      while (taken.has(placeholder));
      next.set(f.kind, n);
      entry = { placeholder, value, kind: f.kind, count: 0, kept: options.keep?.has(value) ?? false };
      byValue.set(value, entry);
    }
    entry.count++;
    text += input.slice(from, f.start) + (entry.kept ? value : entry.placeholder);
    from = f.end;
  }
  return { text: text + input.slice(from), entries: [...byValue.values()], tooMany: false };
}

// ---------------------------------------------------------------------------
// Mappa e ripristino
// ---------------------------------------------------------------------------

export const MAP_ID = 'rrstudio-text-anonymizer';
const ONE_PLACEHOLDER = /^\[\p{Lu}+_\d{1,6}\]$/u;

export function toMap(entries: readonly Entry[]): Map<string, string> {
  return new Map(entries.filter((e) => !e.kept).map((e) => [e.placeholder, e.value]));
}

export function serializeMap(map: ReadonlyMap<string, string>): string {
  return JSON.stringify({ tool: MAP_ID, version: 1, entries: Object.fromEntries(map) }, null, 2) + '\n';
}

/** Legge il file mappa; null se non è una mappa di questo strumento. */
export function parseMap(json: string): Map<string, string> | null {
  let data: unknown;
  try {
    data = JSON.parse(json.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { tool, version, entries } = data as Record<string, unknown>;
  if (tool !== MAP_ID || version !== 1 || typeof entries !== 'object' || entries === null) return null;
  const list = Object.entries(entries);
  if (list.length > MAX_ENTRIES || !list.every(([k, v]) => ONE_PLACEHOLDER.test(k) && typeof v === 'string')) return null;
  return new Map(list as [string, string][]);
}

export interface Restored {
  text: string;
  /** Segnaposto sostituiti (occorrenze). */
  replaced: number;
  /** Segnaposto presenti nel testo ma non nella mappa. */
  unknown: string[];
}

export function restore(text: string, map: ReadonlyMap<string, string>): Restored {
  let replaced = 0;
  const unknown = new Set<string>();
  const out = text.replace(PLACEHOLDER_RE, (p) => {
    const value = map.get(p);
    if (value === undefined) {
      unknown.add(p);
      return p;
    }
    replaced++;
    return value;
  });
  return { text: out, replaced, unknown: [...unknown] };
}
