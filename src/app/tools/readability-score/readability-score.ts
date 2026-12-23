// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Indici di leggibilità. Logica pura.
 *
 * Riferimenti:
 * - Gulpease: Lucisano e Piemontese (1988), indice per l'italiano: 89 + (300·frasi − 10·lettere) / parole.
 * - Flesch Reading Ease: Flesch (1948): 206,835 − 1,015·(parole/frasi) − 84,6·(sillabe/parole).
 * - Flesch-Kincaid grade: Kincaid et al. (1975): 0,39·(parole/frasi) + 11,8·(sillabe/parole) − 15,59.
 *
 * Il conteggio delle sillabe è un'euristica (regole sulle vocali), non un sillabatore: l'errore tipico è di qualche
 * punto percentuale, quindi i punteggi di Flesch sono approssimati. Le frasi finiscono a . ! ? … seguiti da spazio
 * o fine testo, oppure a capo: le abbreviazioni («Sig. Rossi») le spezzano.
 */

export type ReadLang = 'it' | 'en';

export const MAX_TEXT = 200_000;
export const DEFAULT_WPM: Record<ReadLang, number> = { it: 200, en: 238 };
export const SPEAK_WPM = 130;
export const WPM_RANGE = { min: 50, max: 1000 } as const;
export const LONG_DEFAULT = 25;
export const LONG_RANGE = { min: 5, max: 200 } as const;
/** Quante frasi lunghe e parole frequenti si mostrano. */
export const MAX_LONG_SHOWN = 20;
export const TOP_WORDS = 10;

const WORD_RE = /[\p{L}\p{N}]+(?:(?:['’-]|(?<=\p{N})[.,](?=\p{N}))[\p{L}\p{N}]+)*/gu;
const ENDERS = '.!?…';
const CLOSERS = '"»”’\')]}';

/** Parole come sequenze di lettere e cifre; apostrofo e trattino interni non spezzano, e neppure il separatore fra cifre («3,5», «1.000»). */
export function tokenize(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}

/** Lettere e cifre di un testo (spazi e punteggiatura esclusi). */
export function countLetters(text: string): number {
  let n = 0;
  for (const _ of text.matchAll(/[\p{L}\p{N}]/gu)) n++;
  return n;
}

export interface Sentence {
  text: string;
  words: number;
}

/** Divide in frasi (a . ! ? … seguiti da spazio o fine, e a capo); scarta i pezzi senza parole. */
export function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  const push = (raw: string): void => {
    const t = raw.trim();
    const words = tokenize(t).length;
    if (words > 0) out.push({ text: t, words });
  };
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '\n') {
      push(text.slice(start, i));
      start = ++i;
    } else if (ENDERS.includes(c)) {
      let j = i + 1;
      while (j < text.length && (ENDERS.includes(text[j]) || CLOSERS.includes(text[j]))) j++;
      if (j >= text.length || /\s/.test(text[j])) {
        push(text.slice(start, j));
        start = j;
      }
      i = j;
    } else i++;
  }
  push(text.slice(start));
  return out;
}

const IT_VOWELS = /[aeiouàèéìíòóùú]/;
const IT_STRONG = /[aeoàèéìíòóùú]/;

/** Sillabe di una parola italiana: dittonghi e trittonghi contano uno, lo iato (due vocali forti) due. */
function syllablesIt(word: string): number {
  const w = word
    .toLowerCase()
    .replace(/[^a-zàèéìíòóùú]/g, '')
    .replace(/(c|g|sc)i(?=[aou])/g, '$1') // la i di «cia», «gio», «scia» non è una sillaba
    .replace(/qu/g, 'q'); // la u di «qu» è un suono con la vocale seguente
  let count = 0;
  let strong = 0;
  let inRun = false;
  const close = (): void => {
    if (inRun) count += Math.max(strong, 1);
    strong = 0;
    inRun = false;
  };
  for (const c of w) {
    if (IT_VOWELS.test(c)) {
      inRun = true;
      if (IT_STRONG.test(c)) strong++;
    } else close();
  }
  close();
  return Math.max(count, 1);
}

/** Sillabe di una parola inglese: gruppi di vocali, meno la «e» muta finale e le desinenze «-ed»/«-es» mute. */
function syllablesEn(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return w.length === 0 ? 0 : 1;
  if (/[^aeiouy]e$/.test(w) && !/[^aeiouy]le$/.test(w)) w = w.slice(0, -1);
  else if (/[^aeiouytd]ed$/.test(w)) w = w.slice(0, -2);
  else if (/[^aeiouysxzcg]es$/.test(w) && !/(?:ch|sh)es$/.test(w)) w = w.slice(0, -2);
  w = w.replace(/^y/, '');
  return Math.max((w.match(/[aeiouy]+/g) ?? []).length, 1);
}

/** Sillabe di una parola (euristica). Le parti unite da apostrofo o trattino si sommano; le sole cifre valgono 0. */
export function countSyllables(word: string, lang: ReadLang): number {
  let total = 0;
  for (const part of word.split(/['’-]/)) {
    if (!/\p{L}/u.test(part)) continue;
    total += lang === 'it' ? syllablesIt(part) : syllablesEn(part);
  }
  return total;
}

/** Formula di Gulpease senza limiti (può uscire da 0-100 per testi estremi). */
export function gulpeaseRaw(letters: number, words: number, sentences: number): number {
  return 89 + (300 * sentences - 10 * letters) / words;
}
export function fleschRaw(words: number, sentences: number, syllables: number): number {
  return 206.835 - 1.015 * (words / sentences) - 84.6 * (syllables / words);
}
export function fleschKincaidRaw(words: number, sentences: number, syllables: number): number {
  return 0.39 * (words / sentences) + 11.8 * (syllables / words) - 15.59;
}

const oneDecimal = (n: number): number => Math.round(n * 10) / 10;

export type GulpeaseLevel = 'easy' | 'medium' | 'hard' | 'veryHard';
export interface GulpeaseBand {
  level: GulpeaseLevel;
  /** Facile da leggere per chi ha la licenza elementare / media / il diploma superiore. */
  elementary: boolean;
  middle: boolean;
  high: boolean;
}

/** Fasce di Gulpease: ≥80 facile per la licenza elementare, ≥60 per la media, ≥40 per il diploma superiore. */
export function gulpeaseBand(raw: number): GulpeaseBand {
  const score = oneDecimal(raw); // la fascia deve concordare col numero mostrato
  const level: GulpeaseLevel = score >= 80 ? 'easy' : score >= 60 ? 'medium' : score >= 40 ? 'hard' : 'veryHard';
  return { level, elementary: score >= 80, middle: score >= 60, high: score >= 40 };
}

export type FleschLevel = 'veryEasy' | 'easy' | 'fairlyEasy' | 'standard' | 'fairlyDifficult' | 'difficult' | 'veryDifficult';

/** Fasce di Flesch Reading Ease. */
export function fleschBand(raw: number): FleschLevel {
  const score = oneDecimal(raw);
  if (score >= 90) return 'veryEasy';
  if (score >= 80) return 'easy';
  if (score >= 70) return 'fairlyEasy';
  if (score >= 60) return 'standard';
  if (score >= 50) return 'fairlyDifficult';
  if (score >= 30) return 'difficult';
  return 'veryDifficult';
}

/** Durata in secondi per leggere/dire `words` parole a `wpm` parole al minuto. */
export function durationSeconds(words: number, wpm: number): number {
  return Math.round((words / wpm) * 60);
}

/** «m:ss», oppure «h:mm:ss» da un'ora in su. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Valore intero in un intervallo da un campo di testo, oppure `null`. Il campo vuoto non è un errore: vale il predefinito. */
export function parseIntIn(text: string, range: { min: number; max: number }): number | null {
  const t = text.trim();
  if (!/^\d{1,5}$/.test(t)) return null;
  const n = Number(t);
  return n >= range.min && n <= range.max ? n : null;
}

const STOP: Record<ReadLang, ReadonlySet<string>> = {
  it: new Set(
    ('il lo la i gli le un uno una di a da in con su per tra fra del dello della dei degli delle al allo alla ai agli alle dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle ' +
      'e ed o ma se che chi cui non più come anche già sono è era erano essere ha hanno ho abbiamo hai ma però quindi perché quando dove mi ti ci vi si ne lo li lui lei noi voi loro questo questa questi queste quello quella ' +
      'del suo sua suoi sue mio mia miei mie tuo tua tuoi tue molto poco tutto tutti ogni così può fa ' +
      // forme elise, che restano dopo aver diviso all'apostrofo («dell'anno»)
      'dell nell all sull dall coll quell quest').split(' '),
  ),
  en: new Set(
    ('the a an and or but if of to in on at by for with from as is are was were be been being it its this that these those i you he she we they me him her us them my your his our their ' +
      'not no so than then there here have has had do does did will would can could should may might must about into over out up down off just also very more most some any all each which who whom what when where why how ' +
      "don't doesn't didn't isn't aren't wasn't weren't can't won't wouldn't couldn't shouldn't haven't hasn't hadn't i'm i've i'll i'd you're you've you'll we're we've we'll they're they've they'll").split(' '),
  ),
};

export interface WordCount {
  word: string;
  count: number;
}

/**
 * Parole più frequenti (minuscole, almeno 3 lettere, senza numeri). In italiano l'apostrofo divide le elisioni
 * («l'amico» → «amico»); in inglese la parola resta intera («don't») e si toglie solo il possessivo «'s».
 */
export function frequentWords(tokens: string[], lang: ReadLang, ignoreCommon: boolean, limit = TOP_WORDS): WordCount[] {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    const lower = token.toLowerCase().replace(/’/g, "'");
    for (const part of lang === 'it' ? lower.split("'") : [lower.replace(/'s$/, '')]) {
      if (Array.from(part).length < 3 || !/\p{L}/u.test(part)) continue;
      if (ignoreCommon && STOP[lang].has(part)) continue;
      counts.set(part, (counts.get(part) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || (a.word < b.word ? -1 : 1))
    .slice(0, limit);
}

export interface Analysis {
  letters: number;
  words: number;
  sentences: number;
  syllables: number;
  wordsPerSentence: number;
  lettersPerWord: number;
  syllablesPerWord: number;
  /** Gulpease limitato a 0-100. */
  gulpease: number;
  flesch: number;
  fleschKincaid: number;
  /** Frasi sopra la soglia, dalla più lunga, al massimo `MAX_LONG_SHOWN`. */
  longSentences: Sentence[];
  /** Numero totale di frasi sopra la soglia (anche oltre quelle mostrate). */
  longCount: number;
  topWords: WordCount[];
}

export interface AnalyzeOptions {
  lang: ReadLang;
  longAt: number;
  ignoreCommon: boolean;
}

/** Analisi completa; `null` per un testo senza parole. Il testo oltre `MAX_TEXT` caratteri è ignorato dopo il limite. */
export function analyze(input: string, opts: AnalyzeOptions): Analysis | null {
  // NFC: un testo con accenti scomposti (copiato da PDF o macOS) non deve spezzare le parole
  const text = input.slice(0, MAX_TEXT).normalize('NFC');
  const tokens = tokenize(text);
  if (tokens.length === 0) return null;
  const words = tokens.length;
  const letters = countLetters(text);
  const syllables = tokens.reduce((n, t) => n + countSyllables(t, opts.lang), 0);
  const sentences = splitSentences(text);
  const s = sentences.length;
  const long = sentences.filter((x) => x.words > opts.longAt).sort((a, b) => b.words - a.words);
  return {
    letters,
    words,
    sentences: s,
    syllables,
    wordsPerSentence: words / s,
    lettersPerWord: letters / words,
    syllablesPerWord: syllables / words,
    gulpease: Math.min(100, Math.max(0, gulpeaseRaw(letters, words, s))),
    flesch: fleschRaw(words, s, syllables),
    fleschKincaid: fleschKincaidRaw(words, s, syllables),
    longSentences: long.slice(0, MAX_LONG_SHOWN),
    longCount: long.length,
    topWords: frequentWords(tokens, opts.lang, opts.ignoreCommon),
  };
}
