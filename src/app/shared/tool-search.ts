// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Voce cercabile: testi già nella lingua corrente, parole chiave in entrambe le lingue. */
export interface SearchItem {
  id: string;
  title: string;
  description: string;
  keywords: string;
}

/** Minuscole e senza accenti, per confrontare "caffè" con "caffe". */
export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
}

const words = (s: string): string[] => normalizeText(s).split(/[^\p{L}\p{N}#+]+/u).filter(Boolean);

/** Parole che non aiutano a scegliere uno strumento: si ignorano, salvo che la ricerca sia fatta solo di queste. */
const STOP = new Set(
  (
    'a ad al allo alla ai agli alle da dal dalla dai dalle dagli di del dello della dei degli delle in nel nella con su sul sulla per tra fra e o ' +
    'il lo la i gli le l un uno una d come che mio mia miei mie ho mettere fare due online gratis ' +
    'an and the of to from for on or my with into how do free'
  ).split(' '),
);

/** Parole della ricerca che contano. */
export function searchTerms(query: string): string[] {
  const all = words(query);
  const useful = all.filter((w) => !STOP.has(w));
  return useful.length ? useful : all;
}

/** Radice approssimata: basta a far coincidere comprimere/comprimi, foto/foto, resize/resizing. */
export function stem(w: string): string {
  if (w.length < 5) return w;
  const s = w.replace(/(?:are|ere|ire|ando|endo|ato|ata|ati|ate|ing|ed|er|es|s)$/, '');
  const base = s.length >= 4 ? s : w;
  return base.length >= 5 ? base.replace(/[aeio]$/, '') : base;
}

/** Parole che per chi cerca vogliono dire la stessa cosa, in italiano e inglese. */
const SYNONYMS: readonly string[] = [
  'comprimere comprimi ridurre riduci rimpicciolire alleggerire compress shrink reduce smaller',
  'ridimensionare ridimensiona rimpicciolire ingrandire resize',
  'unire unisci fondere accorpare combina merge combine join',
  'dividere dividi separare separa split',
  'convertire converti convertitore trasformare convert converter',
  'calcolare calcola calcolo calcolatore calcolatrice calculate calculator',
  'generare genera generatore creare crea generate generator create make',
  'confrontare confronta confronto differenza differenze compare diff',
  'foto immagine immagini image picture photo',
  'togliere rimuovere rimuovi eliminare cancellare remove delete',
  'oscurare oscura censurare coprire redact blur hide',
  'cifrare cifra criptare crittografare encrypt',
  'decifrare decifra decriptare decrypt',
  'ritagliare ritaglia tagliare taglia crop cut trim',
  'girare ruotare ruota rotate',
  'controllare controlla verificare verifica validare valida check validate',
  'firmare firma sign',
  'contare conta contatore count counter',
  'registrare registratore registrazione record recorder',
  'aprire leggere lettore visualizzare visualizza visualizzatore open read reader view viewer',
  'compilare compila fill',
  'numerare numeri number',
  'scorporare scorporo',
  'anni eta compleanno age birthday',
  'prestito mutuo finanziamento loan mortgage',
  'cronometro stopwatch',
  'sorteggio sorteggi estrazione raffle',
  'voce audio microfono voice microphone',
  'gps posizione location',
];
const SYN = new Map<string, Set<string>>();
for (const group of SYNONYMS) {
  const stems = group.split(' ').map(stem);
  for (const s of stems) SYN.set(s, new Set([...(SYN.get(s) ?? []), ...stems]));
}

/** Parole che dicono solo «che tipo di strumento»: contano se corrispondono, ma non escludono («tip calculator»). */
const GENERIC = new Set(
  'calcolare calcolo calcolatore calcolatrice calculate calculator generatore generator convertitore converter strumento tool programma app sito'.split(' ').map(stem),
);

/** Vero se le due parole differiscono per un solo refuso: lettera in più, in meno, diversa o due vicine scambiate. */
export function oneTypo(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** Parola corta con una lettera saltata («jsn» per «json»): prima e ultima lettera devono coincidere. */
export function skippedLetter(term: string, word: string): boolean {
  return word.length === term.length + 1 && term[0] === word[0] && term.at(-1) === word.at(-1) && oneTypo(term, word);
}

/** Sotto questa lunghezza un refuso si confonde con un'altra parola (meteo/meter). */
const MIN_TYPO = 6;

interface Word {
  w: string;
  stem: string;
}
interface Entry {
  id: string;
  title: string;
  /** Prima parola chiave: l'argomento principale, decide a parità di punteggio. */
  topic: string;
  /** Titolo, parole chiave, descrizione: in ordine di importanza. */
  fields: readonly { weight: number; words: readonly Word[]; compact: string }[];
}

/** Quanto una parola cercata somiglia a una dello strumento (0 = niente). */
function likeness(term: Word, w: Word): number {
  if (term.w === w.w) return 1;
  if (w.w.startsWith(term.w)) return 0.8;
  if (term.stem === w.stem) return 0.8;
  if (SYN.get(term.stem)?.has(w.stem)) return 0.7;
  return term.w.length >= 3 && w.w.includes(term.w) ? 0.4 : 0;
}

/**
 * Indice di ricerca degli strumenti, usato da home, palette (Ctrl/⌘+K) e pagina dei preferiti: ogni parola utile (salvo
 * quelle generiche) deve corrispondere (uguale, inizio, radice, sinonimo o pezzo di parola) e il punteggio premia il titolo.
 * I refusi si tollerano solo per le parole che nessuno strumento contiene.
 */
export class ToolSearch {
  private readonly entries: readonly Entry[];
  private last: { query: string; scores: Map<string, number> } | null = null;

  constructor(items: readonly SearchItem[]) {
    const field = (text: string, weight: number) => {
      const ws = words(text);
      return { weight, words: [...new Set(ws)].map((w) => ({ w, stem: stem(w) })), compact: ws.join('') };
    };
    this.entries = items.map((i) => ({
      id: i.id,
      title: words(i.title).join(' '),
      topic: words(i.keywords)[0] ?? '',
      fields: [field(i.title, 10), field(i.keywords, 6), field(i.description, 3)],
    }));
  }

  /** Punteggio (più alto = prima) degli strumenti trovati; senza ricerca tutti a 0. */
  scores(query: string): ReadonlyMap<string, number> {
    if (this.last?.query === query) return this.last.scores;
    const scores = this.compute(query);
    this.last = { query, scores };
    return scores;
  }

  /** Id trovati, dal più pertinente; a parità resta l'ordine di partenza. */
  search(query: string): string[] {
    return [...this.scores(query)].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }

  /** Strumenti che somigliano a un indirizzo sbagliato (`merge-pdf`): tutte le parole insieme, altrimenti la più rara che trova qualcosa. */
  suggest(slug: string, max = 5): string[] {
    // conta l'ultimo pezzo dell'indirizzo, senza estensione
    const text = (slug.split('/').pop() ?? '').replace(/\.\w{2,5}$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (!text) return [];
    const all = this.search(text);
    if (all.length) return all.slice(0, max);
    const each = searchTerms(text).filter((w) => w.length >= 3).map((w) => this.search(w)).filter((r) => r.length);
    return (each.sort((a, b) => a.length - b.length)[0] ?? []).slice(0, max);
  }

  private compute(query: string): Map<string, number> {
    const terms = searchTerms(query).map((w) => ({ w, stem: stem(w) }));
    if (!terms.length) {
      // solo segni (es. «???»): niente risultati; ricerca vuota: tutti
      return new Map(query.trim() ? [] : this.entries.map((e) => [e.id, 0]));
    }
    const onlyGeneric = terms.every((t) => GENERIC.has(t.stem));
    const phrase = words(query).join(' ');
    const compact = terms.map((t) => t.w).join('');
    let perTerm = terms.map((t) => this.entries.map((e) => this.best(e, (w) => likeness(t, w))));
    perTerm = perTerm.map((row, i) =>
      terms[i].w.length >= MIN_TYPO && row.every((s) => s === 0)
        ? this.entries.map((e) => this.best(e, (w) => (w.w.length >= MIN_TYPO - 1 && oneTypo(terms[i].w, w.w) ? 0.6 : 0)))
        : terms[i].w.length >= 3 && terms[i].w.length < MIN_TYPO && row.every((s) => s === 0)
          ? this.entries.map((e) => this.best(e, (w) => (skippedLetter(terms[i].w, w.w) ? 0.5 : 0)))
          : row,
    );
    const out = new Map<string, number>();
    this.entries.forEach((e, n) => {
      const each = perTerm.map((row) => row[n]);
      const all = each.every((s, i) => s > 0 || GENERIC.has(terms[i].stem)) && each.some((s, i) => s > 0 && (onlyGeneric || !GENERIC.has(terms[i].stem)));
      let score = all ? each.reduce((a, b) => a + b, 0) / each.length : 0;
      // scritto tutto attaccato: «qrcode», «codicefiscale»
      if (compact.length >= 5) {
        for (const f of e.fields) if (f.compact.includes(compact)) score = Math.max(score, f.weight * 0.9);
      }
      if (score === 0) return;
      if (e.title.startsWith(phrase)) score += 3;
      else if (e.title.includes(phrase)) score += 2;
      if (e.topic && terms.some((t) => t.w === e.topic || (t.w.length >= MIN_TYPO && oneTypo(t.w, e.topic)))) score += 0.5;
      out.set(e.id, score);
    });
    return out;
  }

  private best(e: Entry, like: (w: Word) => number): number {
    let max = 0;
    for (const f of e.fields) for (const w of f.words) max = Math.max(max, f.weight * like(w));
    return max;
  }
}
