// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export const MAX_TEXT = 200_000;
export const MIN_WPM = 60;
export const MAX_WPM = 1000;
export const DEFAULT_WPM = 250;
/** Oltre questa lunghezza una parola è divisa in più passi, per stare sullo schermo di un telefono. */
export const MAX_CHUNK = 13;

export type Break = 'none' | 'clause' | 'sentence' | 'paragraph';

export interface Token {
  text: string;
  /** Pausa dovuta alla punteggiatura che segue la parola. */
  pause: Break;
  /** Prima parola di una frase. */
  start: boolean;
  /** Più di 8 caratteri (calcolato una volta: il tempo rimasto si ricalcola a ogni parola). */
  long: boolean;
}

export interface Timing {
  wpm: number;
  /** Pause più lunghe dopo virgole, punti e capoversi. */
  punctuation: boolean;
  /** Più tempo per le parole lunghe. */
  longWords: boolean;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Caratteri visibili: accenti composti ed emoji valgono uno. */
export function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

function chunks(word: string): string[] {
  const out: string[] = [];
  // prima si divide dopo i trattini, poi a lunghezza fissa
  for (const piece of word.match(/[^-‐–—/]*[-‐–—/]+|[^-‐–—/]+/g) ?? []) {
    const g = graphemes(piece);
    const last = out[out.length - 1];
    if (last !== undefined && graphemes(last).length + g.length <= MAX_CHUNK) {
      out[out.length - 1] = last + piece;
    } else if (g.length <= MAX_CHUNK) {
      out.push(piece);
    } else {
      const n = Math.ceil(g.length / (MAX_CHUNK - 1));
      const size = Math.ceil(g.length / n);
      for (let i = 0; i < g.length; i += size) out.push(g.slice(i, i + size).join('') + (i + size < g.length ? '-' : ''));
    }
  }
  return out;
}

function breakOf(word: string): Break {
  if (/[.!?…。！？]["'»”’)\]}]*$/u.test(word)) return 'sentence';
  return /[,;:—–、，；：]["'»”’)\]}]*$/u.test(word) ? 'clause' : 'none';
}

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let start = true;
  for (const paragraph of text.split(/\n[^\S\n]*\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    for (const word of words) {
      // un trattino isolato non è una parola: allunga la pausa di quella prima
      if (/^[-–—]+$/.test(word) && out.length > 0) {
        const prev = out[out.length - 1];
        if (prev.pause === 'none') prev.pause = 'clause';
        continue;
      }
      const parts = chunks(word);
      parts.forEach((part, i) => {
        const pause = i === parts.length - 1 ? breakOf(word) : 'none';
        out.push({ text: part, pause, start, long: graphemes(part).length > 8 });
        start = pause === 'sentence';
      });
    }
    if (words.length > 0 && out.length > 0) {
      out[out.length - 1].pause = 'paragraph';
      start = true;
    }
  }
  return out;
}

/** Posizione (in caratteri visibili) del punto di fissazione, contando dalla prima lettera o cifra. */
export function pivotIndex(word: string): number {
  const g = graphemes(word);
  const isCore = (c: string) => /[\p{L}\p{N}]/u.test(c);
  const first = g.findIndex(isCore);
  if (first < 0) return Math.floor((g.length - 1) / 2);
  let last = g.length - 1;
  while (!isCore(g[last])) last--;
  const len = last - first + 1;
  const offset = len <= 1 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : 3;
  return first + offset;
}

export function splitAtPivot(word: string): [string, string, string] {
  const g = graphemes(word);
  const i = pivotIndex(word);
  return [g.slice(0, i).join(''), g[i] ?? '', g.slice(i + 1).join('')];
}

export function clampWpm(value: number): number {
  return Number.isFinite(value) ? Math.min(MAX_WPM, Math.max(MIN_WPM, Math.round(value))) : DEFAULT_WPM;
}

const PAUSE_FACTOR: Record<Break, number> = { none: 1, clause: 1.5, sentence: 2.2, paragraph: 2.8 };

/** Millisecondi per cui la parola resta a schermo. */
export function delayFor(token: Token, t: Timing): number {
  const extra = t.longWords && token.long ? 0.3 : 0;
  const pause = t.punctuation ? PAUSE_FACTOR[token.pause] : 1;
  return Math.round((60_000 / clampWpm(t.wpm)) * (pause + extra));
}

/** Tempo dalla parola `from` alla fine, in millisecondi. */
export function remainingMs(tokens: readonly Token[], from: number, t: Timing): number {
  let ms = 0;
  for (let i = Math.max(0, from); i < tokens.length; i++) ms += delayFor(tokens[i], t);
  return ms;
}

export function formatDuration(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

/** Inizio della frase corrente o, se ci si è già, di quella precedente. */
export function previousSentence(tokens: readonly Token[], index: number): number {
  for (let i = Math.min(index, tokens.length) - 1; i > 0; i--) if (tokens[i].start) return i;
  return 0;
}

/** Inizio della frase successiva; dall'ultima frase va all'ultima parola. */
export function nextSentence(tokens: readonly Token[], index: number): number {
  for (let i = index + 1; i < tokens.length; i++) if (tokens[i].start) return i;
  return Math.max(0, tokens.length - 1);
}
