// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Frequenze di parole, coppie e terne di un testo. */
import { detectLang, isStopword, type StopChoice, type StopLang } from '../word-counter/text-count';

export const MAX_TEXT = 500_000;
export const MAX_MIN_LENGTH = 30;

export type GramSize = 1 | 2 | 3;
export type Show = 'all' | 'repeated' | 'hapax';

export interface Options {
  size: GramSize;
  stop: StopChoice;
  /** Parole da escludere in più, separate da spazi, virgole o a capo. */
  exclude: string;
  caseSensitive: boolean;
  /** «l'acqua» vale «l'» più «acqua». */
  splitElisions: boolean;
  numbers: boolean;
  minLength: number;
  show: Show;
}

export interface Term {
  term: string;
  count: number;
  /** Percentuale sul totale delle parole (o delle coppie, o terne) del testo. */
  percent: number;
}

export interface Analysis {
  lang: StopLang | null;
  totalWords: number;
  distinctWords: number;
  /** Parole che compaiono una sola volta. */
  hapaxWords: number;
  /** Voci dopo i filtri, dalla più frequente. */
  terms: Term[];
}

const ELIDED = new Set(
  'l un d c m t s v n dell nell all dall sull coll quell quest bell buon sant senz tutt anch com dov quand quant nient mezz'.split(' '),
);
/** Parole elise che gli elenchi condivisi non hanno. */
const EXTRA_STOP = new Set("coll quell quest bell buon senz tutt anch com dov quand quant".split(' '));

/** Un numero con separatori, oppure lettere e cifre con apostrofi e trattini interni. */
const TOKEN = /\p{N}+(?:[.,]\p{N}+)+|[\p{L}\p{N}\p{M}]+(?:['’\-‐][\p{L}\p{N}\p{M}]+)*/gu;
/** Punteggiatura e righe vuote: coppie e terne non le scavalcano. */
const BOUNDARY = /[.!?;:…,()[\]{}"«»“”—–]+(?!\p{N})|\n[ \t]*\n/u;
const NUMBER = /^[\p{N}.,\-‐]+$/u;

/** Le parole del testo, divise in frasi. I numeri, se esclusi, interrompono la frase. */
export function segments(text: string, o: Pick<Options, 'caseSensitive' | 'splitElisions' | 'numbers'>): string[][] {
  const out: string[][] = [];
  for (const part of text.slice(0, MAX_TEXT).normalize('NFC').replace(/\r\n?/g, '\n').split(BOUNDARY)) {
    let current: string[] = [];
    const flush = () => {
      if (current.length) out.push(current);
      current = [];
    };
    for (const [raw] of part.matchAll(TOKEN)) {
      let word = raw.replace(/’/g, "'").replace(/‐/g, '-');
      if (!o.caseSensitive) word = word.toLocaleLowerCase('it');
      if (!o.numbers && NUMBER.test(word)) {
        flush();
        continue;
      }
      if (o.splitElisions) {
        let cut = word.indexOf("'");
        while (cut > 0 && ELIDED.has(word.slice(0, cut).toLowerCase())) {
          current.push(word.slice(0, cut + 1));
          word = word.slice(cut + 1);
          cut = word.indexOf("'");
        }
      }
      current.push(word);
    }
    flush();
  }
  return out;
}

function join(words: readonly string[]): string {
  return words.reduce((out, w) => (out === '' ? w : out.endsWith("'") ? out + w : `${out} ${w}`), '');
}

export function analyze(text: string, o: Options): Analysis {
  const parts = segments(text, o);
  const all = parts.flat();
  const lang: StopLang | null = o.stop === 'none' ? null : o.stop === 'auto' ? detectLang(all) : o.stop;
  const excluded = new Set(
    o.exclude.replace(/’/g, "'").toLowerCase().split(/[\s,;]+/u).filter(Boolean),
  );

  const single = new Map<string, number>();
  for (const w of all) single.set(w, (single.get(w) ?? 0) + 1);
  let hapaxWords = 0;
  for (const n of single.values()) if (n === 1) hapaxWords++;

  /** Vale come inizio o fine di una voce. */
  const keeps = (word: string) => {
    const low = word.toLowerCase();
    const bare = low.endsWith("'") ? low.slice(0, -1) : low;
    if (excluded.has(low) || excluded.has(bare)) return false;
    if (lang && (isStopword(low, lang) || isStopword(bare, lang) || (lang === 'it' && EXTRA_STOP.has(bare)))) return false;
    return Array.from(bare).length >= o.minLength;
  };

  const freq = new Map<string, number>();
  let total = 0;
  for (const words of parts) {
    for (let i = 0; i + o.size <= words.length; i++) {
      total++;
      // le parole vuote contano solo agli estremi: «carta di credito» resta intera
      if (!keeps(words[i]) || !keeps(words[i + o.size - 1])) continue;
      const term = o.size === 1 ? words[i] : join(words.slice(i, i + o.size));
      freq.set(term, (freq.get(term) ?? 0) + 1);
    }
  }
  const terms = [...freq]
    .filter(([, n]) => o.show === 'all' || (o.show === 'hapax' ? n === 1 : n > 1))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it'))
    .map(([term, count]) => ({ term, count, percent: (count / total) * 100 }));
  return { lang, totalWords: all.length, distinctWords: single.size, hapaxWords, terms };
}

/** CSV con intestazione; `sep` e `decimal` secondo la lingua dell'interfaccia. */
export function toCsv(terms: readonly Term[], header: readonly string[], sep: ';' | ','): string {
  const cell = (s: string) => (s.includes(sep) || /["\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const percent = (v: number) => (sep === ';' ? v.toFixed(2).replace('.', ',') : v.toFixed(2));
  return [header, ...terms.map((t) => [t.term, String(t.count), percent(t.percent)])].map((r) => r.map(cell).join(sep)).join('\r\n') + '\r\n';
}
