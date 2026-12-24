// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** A capo, unione di righe, rientri e prefissi, giustificazione, con larghezza dei caratteri da terminale. */

export const MAX_INPUT = 200_000;
export const MAX_WIDTH = 1000;
export const MAX_INDENT = 100;

export const OPERATIONS = ['wrap', 'justify', 'join', 'affix'] as const;
export type Operation = (typeof OPERATIONS)[number];

// --- larghezza -------------------------------------------------------------------------------------------------

/** Intervalli «Wide» e «Fullwidth» di East Asian Width (UAX #11), blocchi principali. */
const WIDE_RANGES: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f], [0x2329, 0x232a], [0x2e80, 0x303e], [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff],
  [0xa000, 0xa4cf], [0xa960, 0xa97f], [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe10, 0xfe19], [0xfe30, 0xfe6f],
  [0xff00, 0xff60], [0xffe0, 0xffe6], [0x16fe0, 0x16fe4], [0x17000, 0x18cff], [0x1aff0, 0x1b2ff], [0x1f200, 0x1f2ff],
  [0x20000, 0x2fffd], [0x30000, 0x3fffd],
];

const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|[#*0-9]\uFE0F?\u20E3/u;
/** Segni che da soli non occupano colonne (controlli, combinanti, caratteri di formato). */
const ZERO = /^[\p{Mn}\p{Me}\p{Cc}\p{Cf}]+$/u;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Caratteri visibili (grafemi): un'emoji composta o una lettera con accento combinante contano una volta. */
export function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

function isWide(cp: number): boolean {
  return cp >= 0x1100 && WIDE_RANGES.some(([a, b]) => cp >= a && cp <= b);
}

function graphemeWidth(g: string, wide: boolean): number {
  if (g.length === 1) {
    const c = g.charCodeAt(0);
    if (c >= 0x20 && c < 0x7f) return 1;
  }
  if (!wide) return 1;
  if (ZERO.test(g)) return 0;
  return EMOJI.test(g) || isWide(g.codePointAt(0)!) ? 2 : 1;
}

/** Colonne occupate. Con `wide`, CJK ed emoji valgono 2 e i segni di larghezza nulla 0; altrimenti 1 per grafema. */
export function displayWidth(text: string, wide: boolean): number {
  let n = 0;
  for (const g of graphemes(text)) n += graphemeWidth(g, wide);
  return n;
}

export function maxLineWidth(text: string, wide: boolean): number {
  return text.split('\n').reduce((m, l) => Math.max(m, displayWidth(l, wide)), 0);
}

// --- a capo ----------------------------------------------------------------------------------------------------

export interface WrapOptions {
  width: number;
  /** CJK ed emoji larghi due colonne. */
  wide: boolean;
  /** Spezza le parole più lunghe della riga. */
  breakWords: boolean;
  /** Unisce le righe di ogni paragrafo prima di andare a capo. */
  reflow: boolean;
  /** Rientro della prima riga e delle successive (rientro sporgente). */
  indent: number;
  hanging: number;
}

/** Scritture senza spazi fra le parole: si può andare a capo fra un carattere e l'altro. */
const CJK = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uff60]/u;
/** Punteggiatura che non deve iniziare una riga, e che non deve chiuderla. */
const NO_START = /^[、。，．・：；？！）］｝」』】〉》〕ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/u;
const NO_END = /[（［｛「『【〈《〔]$/u;
/** Spazi che separano le parole: quelli unificatori (U+00A0, U+202F, U+2007) restano dentro la parola. */
const SPACES = /[ \t\f\v\r\u1680\u2000-\u2006\u2008-\u200a\u205f\u3000]+/u;

interface Token {
  text: string;
  width: number;
  /** C'era uno spazio prima. */
  space: boolean;
}

function tokenize(line: string, wide: boolean): Token[] {
  const tokens: Token[] = [];
  for (const word of line.split(SPACES)) {
    if (word === '') continue;
    let space = true;
    let part = '';
    let width = 0;
    let partCjk = false;
    const flush = (): void => {
      if (part === '') return;
      tokens.push({ text: part, width, space });
      space = false;
      part = '';
      width = 0;
    };
    for (const g of graphemes(word)) {
      const cjk = CJK.test(g);
      if (part !== '' && (cjk || partCjk) && !NO_START.test(g) && !NO_END.test(part)) flush();
      part += g;
      width += graphemeWidth(g, wide);
      partCjk = cjk;
    }
    flush();
  }
  return tokens;
}

/** Spezza un testo senza spazi in pezzi larghi al massimo `max` colonne (almeno un grafema per pezzo). */
function chop(text: string, first: number, rest: number, wide: boolean): { text: string; width: number }[] {
  const out: { text: string; width: number }[] = [];
  let cur = '';
  let w = 0;
  for (const g of graphemes(text)) {
    const gw = graphemeWidth(g, wide);
    if (cur !== '' && w + gw > (out.length ? rest : first)) {
      out.push({ text: cur, width: w });
      cur = '';
      w = 0;
    }
    cur += g;
    w += gw;
  }
  if (cur !== '') out.push({ text: cur, width: w });
  return out;
}

/** Righe di un paragrafo, ciascuna come elenco di parole (senza rientro). */
function layout(line: string, o: WrapOptions): Token[][] {
  const lines: Token[][] = [];
  let cur: Token[] = [];
  let used = 0;
  const room = (): number => Math.max(1, o.width - (lines.length ? o.hanging : o.indent));
  const push = (): void => {
    lines.push(cur);
    cur = [];
    used = 0;
  };
  for (const t of tokenize(line, o.wide)) {
    const gap = cur.length && t.space ? 1 : 0;
    if (cur.length && used + gap + t.width > room()) push();
    if (!cur.length && t.width > room() && o.breakWords) {
      const pieces = chop(t.text, room(), Math.max(1, o.width - o.hanging), o.wide);
      pieces.forEach((p, i) => {
        cur.push({ ...p, space: i === 0 && t.space });
        used = p.width;
        if (i < pieces.length - 1) push();
      });
      continue;
    }
    used += (cur.length && t.space ? 1 : 0) + t.width;
    cur.push(t);
  }
  if (cur.length) push();
  return lines;
}

function lineText(tokens: readonly Token[]): string {
  return tokens.map((t, i) => (i && t.space ? ' ' : '') + t.text).join('');
}

/** Distribuisce gli spazi fra le parole, partendo da sinistra, fino a riempire `width` colonne. */
function justifyLine(tokens: readonly Token[], width: number): string {
  const gaps = tokens.filter((t, i) => i > 0 && t.space).length;
  const used = tokens.reduce((n, t, i) => n + t.width + (i && t.space ? 1 : 0), 0);
  let extra = width - used;
  if (!gaps || extra <= 0) return lineText(tokens);
  const each = Math.floor(extra / gaps);
  extra %= gaps;
  return tokens.map((t, i) => (i && t.space ? ' '.repeat(1 + each + (extra-- > 0 ? 1 : 0)) : '') + t.text).join('');
}

/** Unisce due righe: fra due caratteri CJK non serve lo spazio. */
function glue(a: string, b: string): string {
  if (a === '') return b;
  const last = Array.from(a.slice(-2)).pop()!;
  return a + (CJK.test(last) && CJK.test(b) ? '' : ' ') + b;
}

function normalize(text: string): string {
  return text.replace(/\r\n?|\u2028|\u2029/g, '\n');
}

/** Paragrafi (righe non vuote consecutive); le righe vuote restano come elementi `null`. */
function paragraphs(text: string): (string[] | null)[] {
  const out: (string[] | null)[] = [];
  let cur: string[] | null = null;
  for (const line of normalize(text).split('\n')) {
    if (line.trim() === '') {
      out.push(null);
      cur = null;
    } else if (cur) cur.push(line);
    else out.push((cur = [line]));
  }
  return out;
}

/** A capo alla larghezza scelta; con `justify` le righe sono allineate anche a destra (tranne l'ultima). */
export function wrapText(text: string, o: WrapOptions, justify = false): string {
  const out: string[] = [];
  for (const p of paragraphs(text)) {
    if (p === null) {
      out.push('');
      continue;
    }
    const units = o.reflow ? [p.map((l) => l.trim()).reduce(glue, '')] : p;
    for (const unit of units) {
      const lines = layout(unit, o);
      lines.forEach((tokens, i) => {
        const pad = i ? o.hanging : o.indent;
        const body = justify && i < lines.length - 1 ? justifyLine(tokens, o.width - pad) : lineText(tokens);
        out.push(' '.repeat(pad) + body);
      });
    }
  }
  return out.join('\n');
}

// --- unione righe ----------------------------------------------------------------------------------------------

export interface JoinOptions {
  separator: string;
  trim: boolean;
  skipEmpty: boolean;
  /** Unisce ogni paragrafo per conto suo, lasciando le righe vuote fra l'uno e l'altro. */
  keepParagraphs: boolean;
}

/** Nel campo del separatore `\n`, `\t` e `\\` valgono a capo, tabulazione e barra. */
export function unescapeSeparator(value: string): string {
  return value.replace(/\\([nt\\])/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : '\\'));
}

export function joinLines(text: string, o: JoinOptions): string {
  const join = (lines: string[]): string => {
    let l = o.trim ? lines.map((x) => x.trim()) : lines;
    if (o.skipEmpty) l = l.filter((x) => x.trim() !== '');
    return l.join(o.separator);
  };
  if (!o.keepParagraphs) return join(normalize(text).split('\n'));
  return paragraphs(text)
    .filter((p): p is string[] => p !== null)
    .map(join)
    .join('\n\n');
}

// --- rientri, prefisso e suffisso ------------------------------------------------------------------------------

export interface AffixOptions {
  prefix: string;
  suffix: string;
  /** Spazi (o tabulazioni) da aggiungere a inizio riga. */
  add: number;
  tab: boolean;
  /** Caratteri di spaziatura iniziali da togliere, al massimo. */
  remove: number;
  skipEmpty: boolean;
}

/** Per ogni riga: toglie il rientro richiesto, poi aggiunge rientro, prefisso e suffisso. */
export function affixLines(text: string, o: AffixOptions): string {
  const pad = (o.tab ? '\t' : ' ').repeat(o.add);
  const strip = o.remove > 0 ? new RegExp(`^[ \\t]{1,${o.remove}}`) : null;
  return normalize(text)
    .split('\n')
    .map((line) => {
      if (o.skipEmpty && line.trim() === '') return line;
      return pad + o.prefix + (strip ? line.replace(strip, '') : line) + o.suffix;
    })
    .join('\n');
}

// --- controllo dei numeri --------------------------------------------------------------------------------------

/** Intero nell'intervallo, oppure `null`. */
export function parseCount(value: string, min: number, max: number): number | null {
  if (!/^\s*\d+\s*$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}
