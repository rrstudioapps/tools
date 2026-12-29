// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
//
// Sillabazione italiana a regole. La pronuncia (dove cade l'accento su «i» e «u») non si ricava dalla grafia:
// le parole più comuni con iato sono nell'elenco EXCEPTIONS, per le altre vale la regola del dittongo.

export const MAX_TEXT = 20000;
export const MIN_WIDTH = 8;
export const MAX_WIDTH = 200;
export const SOFT_HYPHEN = '\u00AD';

/** Parole che le regole non possono indovinare: iati con «i»/«u» accentata non scritta e composti con «sub». */
const EXCEPTION_LIST = [
  'al-le-gri-a', 'al-ler-gi-a', 'al-ler-gi-e', 'ba-u-le', 'ba-u-li', 'bu-e', 'bu-gi-a', 'bu-gi-e', 'com-pa-gni-a', 'du-e', 'e-go-i-smo', 'e-go-i-sta',
  'e-ner-gi-a', 'e-ro-i-na', 'fa-i-na', 'far-ma-ci-a', 'far-ma-ci-e', 'fol-li-a', 'ma-gi-a', 'ma-gi-e', 'mi-a', 'mi-o',
  'pa-u-ra', 'pa-u-re', 'pa-u-ro-so', 'po-e-si-a', 'po-e-si-e', 'ri-a-pri-re', 'ri-a-ve-re', 'ri-u-ni-re', 'ri-u-nio-ne',
  'ri-u-nio-ni', 'spa-u-ri-to', 'su-a', 'sub-lin-gua-le', 'sub-lo-ca-re', 'sub-lo-ca-zio-ne', 'sub-lu-na-re', 'su-o',
  'tu-a', 'tu-o', 'vi-a', 'vi-e', 'zi-a', 'zi-e', 'zi-i', 'zi-o',
];
export const EXCEPTIONS: ReadonlyMap<string, readonly number[]> = new Map(
  EXCEPTION_LIST.map((e) => {
    const parts = e.split('-');
    const cuts: number[] = [];
    let at = 0;
    for (const p of parts.slice(0, -1)) cuts.push((at += p.length));
    return [parts.join(''), cuts];
  }),
);

const STRONG = 'aeoàèéòóáâêôäëö';
const ACCENTED_WEAK = 'ìíùúîûï';
const WEAK = 'iuyü' + ACCENTED_WEAK;
const isVowel = (c: string) => STRONG.includes(c) || WEAK.includes(c);
const isAccentedWeak = (c: string) => ACCENTED_WEAK.includes(c);

/** Vero se il gruppo di consonanti può aprire una sillaba. */
function validOnset(c: string): boolean {
  if (c.length === 1) return true;
  // s impura: s + consonante (diversa da s) o gruppo che può a sua volta aprire una sillaba
  if (c[0] === 's') return c[1] !== 's' && validOnset(c.slice(1));
  if (/^(ch|gh|gn|gl|ph|th|wh|sh)$/.test(c)) return true;
  // muta (o f, v) + liquida
  return /^([bcdfgkptv]|ch|ph|th)[lr]$/.test(c);
}

/** Posizioni (indici nella parola di sole lettere minuscole) prima delle quali comincia una nuova sillaba. */
function ruleBreaks(w: string): number[] {
  const cuts: number[] = [];
  let i = 0;
  while (i < w.length && !isVowel(w[i])) i++;
  while (i < w.length) {
    // dentro una sequenza di vocali
    while (i + 1 < w.length && isVowel(w[i + 1])) {
      const a = w[i];
      const b = w[i + 1];
      const after = w[i + 2] ?? '';
      const hiatus =
        (STRONG.includes(a) && STRONG.includes(b)) ||
        isAccentedWeak(a) ||
        (isAccentedWeak(b) && STRONG.includes(a)) ||
        // «i» o «u» fra due vocali si lega alla seguente (no-ia, a-iuo-la)
        (STRONG.includes(a) && WEAK.includes(b) && after !== '' && isVowel(after));
      if (hiatus) cuts.push(i + 1);
      i++;
    }
    // gruppo di consonanti fino alla vocale successiva
    let j = i + 1;
    while (j < w.length && !isVowel(w[j])) j++;
    if (j >= w.length) break;
    const cluster = w.slice(i + 1, j);
    if (cluster === '') {
      i = j;
      continue;
    }
    // nessun gruppo iniziale supera le quattro lettere («schr»)
    let k = Math.max(0, cluster.length - 4);
    while (k < cluster.length - 1 && !validOnset(cluster.slice(k))) k++;
    cuts.push(i + 1 + k);
    i = j;
  }
  return cuts;
}

/** Divide in sillabe una parola (lettere e apostrofi): la concatenazione dei pezzi è la parola data. */
export function syllabify(word: string): string[] {
  let letters = '';
  const at: number[] = [];
  for (let i = 0; i < word.length; i++) {
    const c = word[i];
    if (c === "'" || c === '’') continue;
    letters += c.toLowerCase()[0];
    at.push(i);
  }
  let cuts = EXCEPTIONS.get(letters) ?? ruleBreaks(letters);
  // in «-logìa» la i è accentata ma non lo si scrive: psi-co-lo-gi-a (non «-logia-» di «logiaco»)
  if (/logi[ae]$/.test(letters) && !cuts.includes(letters.length - 1)) cuts = [...cuts, letters.length - 1];
  const out: string[] = [];
  let start = 0;
  for (const k of cuts) {
    const pos = at[k];
    // mai andare a capo subito dopo un apostrofo
    if (pos === undefined || /['’]/.test(word[pos - 1] ?? '')) continue;
    out.push(word.slice(start, pos));
    start = pos;
  }
  out.push(word.slice(start));
  return out;
}

export interface Token {
  text: string;
  /** Solo per le parole. */
  syllables?: string[];
}

const WORD = /\p{L}+(?:['’]\p{L}+)*['’]?/gu;

/** Testo → parole (con sillabe) e tutto il resto, nell'ordine. */
export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: m[0], syllables: syllabify(m[0]) });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function joinText(tokens: readonly Token[], separator: string): string {
  return tokens.map((t) => (t.syllables ? t.syllables.join(separator) : t.text)).join('');
}

export interface WordRow {
  word: string;
  split: string;
  count: number;
}

export interface Stats {
  words: number;
  syllables: number;
  /** Parole diverse (senza distinguere le maiuscole), nell'ordine di comparsa. */
  rows: WordRow[];
}

export function stats(tokens: readonly Token[]): Stats {
  let words = 0;
  let syllables = 0;
  const rows = new Map<string, WordRow>();
  for (const t of tokens) {
    if (!t.syllables) continue;
    words++;
    syllables += t.syllables.length;
    const key = t.text.toLowerCase();
    if (!rows.has(key)) rows.set(key, { word: t.text, split: t.syllables.join('-'), count: t.syllables.length });
  }
  return { words, syllables, rows: [...rows.values()] };
}

const letterCount = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').length;

/** Punti in cui un blocco senza spazi si può spezzare: fine di ogni pezzo, e se serve il trattino. */
function breakPoints(chunk: string): { at: number; hyphen: boolean }[] {
  const points: { at: number; hyphen: boolean }[] = [];
  let offset = 0;
  for (const t of tokenize(chunk)) {
    if (t.syllables) {
      let pos = offset;
      for (const s of t.syllables.slice(0, -1)) points.push({ at: (pos += s.length), hyphen: true });
    } else {
      // dopo un trattino già scritto si va a capo senza aggiungerne un altro
      for (let i = 0; i < t.text.length; i++) if (t.text[i] === '-') points.push({ at: offset + i + 1, hyphen: false });
    }
    offset += t.text.length;
  }
  // mai una sola lettera in fondo alla riga o a capo
  return points.filter((p) => letterCount(chunk.slice(0, p.at)) >= 2 && letterCount(chunk.slice(p.at)) >= 2);
}

export interface Wrapped {
  text: string;
  lines: number;
  /** Righe più lunghe del limite perché contengono un pezzo che non si può dividere. */
  overflow: number;
}

/** Va a capo entro `width` caratteri, spezzando le parole solo tra una sillaba e l'altra. */
export function wrapText(text: string, width: number): Wrapped {
  const max = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.floor(width) || MIN_WIDTH));
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (let chunk of paragraph.split(/[ \t]+/)) {
      while (chunk !== '') {
        const gap = line === '' ? '' : ' ';
        const room = max - line.length - gap.length;
        if (chunk.length <= room) {
          line += gap + chunk;
          break;
        }
        const fits = breakPoints(chunk).filter((p) => p.at + (p.hyphen ? 1 : 0) <= room);
        const p = fits[fits.length - 1];
        if (p) {
          lines.push(line + gap + chunk.slice(0, p.at) + (p.hyphen ? '-' : ''));
          line = '';
          chunk = chunk.slice(p.at);
        } else if (line !== '') {
          lines.push(line);
          line = '';
        } else {
          // più lungo della riga e senza punti di divisione utili: resta intero
          const first = breakPoints(chunk)[0];
          lines.push(first ? chunk.slice(0, first.at) + (first.hyphen ? '-' : '') : chunk);
          chunk = first ? chunk.slice(first.at) : '';
        }
      }
    }
    // un paragrafo vuoto resta vuoto; dopo un blocco intero in fondo non si aggiunge una riga
    if (line !== '' || paragraph.trim() === '') lines.push(line);
  }
  return { text: lines.join('\n'), lines: lines.length, overflow: lines.filter((l) => l.length > max).length };
}
