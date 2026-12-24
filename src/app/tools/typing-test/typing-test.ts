// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export type TextLang = 'it' | 'en';

/** Lunghezza massima del testo proprio (caratteri). */
export const MAX_CUSTOM = 5000;
/** Lunghezza massima del testo proprio che entra nel link di condivisione. */
export const MAX_SHARED_TEXT = 1000;
/** Parole generate: bastano per 120 secondi anche oltre 200 PPM. */
export const WORD_COUNT = 450;
/** Secondi scelti dall'utente; 0 = fino alla fine del testo. */
export const DURATIONS = [15, 30, 60, 120] as const;

const WORDS: Record<TextLang, readonly string[]> = {
  it: (
    'casa tempo anno giorno cosa uomo donna vita mano occhio parte mondo ora paese momento modo lavoro punto caso volta ' +
    'strada città acqua terra aria fuoco sole luna mare monte fiume albero fiore pane vino latte libro carta penna porta ' +
    'finestra tavolo sedia letto cucina scuola amico padre madre figlio nome parola storia idea forza voce testa cuore piede ' +
    'grande piccolo nuovo vecchio buono bello primo ultimo alto basso lungo breve chiaro scuro caldo freddo facile forte ' +
    'essere avere fare dire andare vedere sapere dare stare volere venire dovere potere parlare trovare sentire lasciare ' +
    'prendere guardare mettere pensare passare credere portare tornare sembrare tenere capire morire chiamare conoscere ' +
    'sempre mai ancora già oggi domani ieri subito presto tardi molto poco troppo bene male così anche solo quasi ' +
    'però perché quando mentre dopo prima sopra sotto dentro fuori vicino lontano insieme senza verso contro più città'
  ).split(' '),
  en: (
    'the of and to in is you that it he was for on are as with his they at be this have from one had word but not what ' +
    'all were we when your can said there use each which she do how their if will up other about out many then them these ' +
    'so some her would make like him into time has look two more write go see number no way could people my than first water ' +
    'been call who oil its now find long down day did get come made may part over new sound take only little work know ' +
    'place year live me back give most very after thing our just name good sentence man think say great where help through ' +
    'much before line right too mean old any same tell boy follow came want show also around form three small set put end'
  ).split(' '),
};

/** Generatore pseudo-casuale con seme (mulberry32). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Parole comuni a caso, senza ripetere due volte di fila la stessa. */
export function randomText(lang: TextLang, seed: number, count = WORD_COUNT): string {
  const list = WORDS[lang];
  const rnd = prng(seed);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let j = Math.floor(rnd() * list.length);
    if (list[j] === out[i - 1]) j = (j + 1) % list.length;
    out.push(list[j]);
  }
  return out.join(' ');
}

/**
 * Rende digitabile un testo incollato: virgolette e trattini tipografici diventano quelli della tastiera,
 * spazi e a capo diventano un solo spazio, i caratteri di controllo e invisibili spariscono.
 */
export function normalizeTarget(text: string): string {
  const clean = text
    .normalize('NFC')
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟«»″]/g, '"')
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .trim();
  return Array.from(clean).slice(0, MAX_CUSTOM).join('').trimEnd();
}

export interface Typing {
  /** Caratteri da scrivere (punti di codice). */
  readonly target: readonly string[];
  readonly typed: readonly string[];
  /** Battute di inserimento (le cancellazioni non contano). */
  readonly keystrokes: number;
  readonly errors: number;
  /** Per carattere atteso: quante volte è stato proposto e quante è stato sbagliato. */
  readonly keys: ReadonlyMap<string, { total: number; errors: number }>;
}

export function newTyping(text: string): Typing {
  return { target: Array.from(text), typed: [], keystrokes: 0, errors: 0, keys: new Map() };
}

export const isComplete = (s: Typing): boolean => s.target.length > 0 && s.typed.length >= s.target.length;

/**
 * Aggiorna lo stato dal nuovo valore del campo: conta come battute solo i caratteri dopo il prefisso comune,
 * così le correzioni restano contate fra gli errori. Ciò che supera il testo da scrivere è ignorato.
 */
export function applyInput(s: Typing, value: string): Typing {
  const next = Array.from(value.normalize('NFC').replace(/’/g, "'").replace(/\s/g, ' ')).slice(0, s.target.length);
  let same = 0;
  while (same < next.length && same < s.typed.length && next[same] === s.typed[same]) same++;
  let { keystrokes, errors } = s;
  const keys = new Map(s.keys);
  for (let i = same; i < next.length; i++) {
    const expected = s.target[i];
    const wrong = next[i] !== expected;
    const k = keys.get(expected) ?? { total: 0, errors: 0 };
    keys.set(expected, { total: k.total + 1, errors: k.errors + (wrong ? 1 : 0) });
    keystrokes++;
    if (wrong) errors++;
  }
  return { target: s.target, typed: next, keystrokes, errors, keys };
}

export interface Result {
  /** Parole al minuto: caratteri giusti / 5 al minuto. */
  wpm: number;
  /** Tutti i caratteri scritti / 5 al minuto. */
  raw: number;
  /** Battute giuste sul totale, in percentuale (100 senza battute). */
  accuracy: number;
  correct: number;
  typed: number;
  errors: number;
  seconds: number;
}

export function result(s: Typing, ms: number): Result {
  let correct = 0;
  s.typed.forEach((c, i) => {
    if (c === s.target[i]) correct++;
  });
  const minutes = ms / 60000;
  const perMinute = (n: number) => (ms >= 1000 ? n / 5 / minutes : 0);
  return {
    wpm: perMinute(correct),
    raw: perMinute(s.typed.length),
    accuracy: s.keystrokes ? ((s.keystrokes - s.errors) / s.keystrokes) * 100 : 100,
    correct,
    typed: s.typed.length,
    errors: s.errors,
    seconds: ms / 1000,
  };
}

export interface KeyError {
  key: string;
  errors: number;
  total: number;
}

/** Tasti più sbagliati: prima per numero di errori, poi per percentuale, poi per carattere. */
export function worstKeys(s: Typing, limit = 10): KeyError[] {
  return [...s.keys]
    .filter(([, v]) => v.errors > 0)
    .map(([key, v]) => ({ key, ...v }))
    .sort((a, b) => b.errors - a.errors || b.errors / b.total - a.errors / a.total || a.key.localeCompare(b.key))
    .slice(0, limit);
}

/** Inizio della finestra di testo mostrata: avanza a blocchi, sempre all'inizio di una parola. */
export function windowStart(target: readonly string[], pos: number, step = 100): number {
  let i = Math.max(0, (Math.floor(pos / step) - 1) * step);
  if (i === 0) return 0;
  const limit = Math.min(pos, i + 30);
  while (i < limit && target[i - 1] !== ' ') i++;
  return i;
}
