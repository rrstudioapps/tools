// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { detectLang, isStopword, words, type StopChoice, type StopLang } from '../word-counter/text-count';
import { prng } from '../typing-test/typing-test';

export type { StopChoice, StopLang };

export const MAX_TEXT = 200_000;
export const MAX_SHARED_TEXT = 2000;
export const MIN_WORDS = 10;
export const MAX_WORDS = 200;

export const SHAPES = {
  landscape: { width: 1200, height: 800 },
  square: { width: 1000, height: 1000 },
  portrait: { width: 800, height: 1200 },
} as const;
export type Shape = keyof typeof SHAPES;

export const PALETTES = {
  ink: { bg: '#ffffff', colors: ['#111111', '#3d3d3d', '#5c5c5c', '#767676'] },
  ocean: { bg: '#ffffff', colors: ['#03396c', '#005b96', '#1b7a8c', '#2f5d9e', '#14566b'] },
  sunset: { bg: '#fffaf3', colors: ['#9b1d20', '#c4471c', '#a35d00', '#7a2e5d', '#5b2a86'] },
  forest: { bg: '#fbfdf8', colors: ['#1e4d2b', '#3f6b2a', '#6b5b1e', '#2c5f56', '#5a3e2b'] },
  night: { bg: '#12131a', colors: ['#f4d35e', '#7bdff2', '#f7a1c4', '#b2f7a5', '#ffffff'] },
} as const;
export type Palette = keyof typeof PALETTES;

export const FONTS = {
  sans: 'Arial, Helvetica, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"Courier New", Courier, monospace',
} as const;
export type Font = keyof typeof FONTS;

export type Rotation = 'none' | 'some' | 'many';

export interface CountOptions {
  stop: StopChoice;
  maxWords: number;
  /** Parole da escludere, separate da spazi, virgole o a capo. */
  exclude: string;
}

export interface WordCount {
  word: string;
  count: number;
}

/** Elisioni italiane: «l'albero» conta come «albero». */
const ELISION = /^(?:l|un|d|c|m|t|s|v|n|dell|nell|all|dall|sull|coll|quell|quest|bell|sant|senz|tutt|anch|com|dov)'(?=\p{L})/u;
/** Forme comuni che gli elenchi condivisi non hanno. */
const EXTRA_STOP: Record<StopLang, ReadonlySet<string>> = {
  it: new Set('cosa così dopo prima essa esso essi esse fino fin poi mentre senza sempre solo tanto tra verso ciò cui sono stesso stessa stessi stesse può possono deve devono viene vengono'.split(' ')),
  en: new Set('may might must shall also upon yet ever however therefore thus within without cannot i\'m i\'ve i\'ll you\'re we\'re they\'re can\'t won\'t didn\'t doesn\'t wasn\'t haven\'t hasn\'t'.split(' ')),
};

const clean = (word: string): string => word.toLocaleLowerCase('it').replace(/’/gu, "'");

export function countWords(text: string, opts: CountOptions): { lang: StopLang | null; items: WordCount[]; distinct: number } {
  const all = words(text.slice(0, MAX_TEXT).normalize('NFC'));
  const lang: StopLang | null = opts.stop === 'none' ? null : opts.stop === 'auto' ? detectLang(all) : opts.stop;
  const excluded = new Set(opts.exclude.split(/[\s,;]+/u).filter(Boolean).map(clean));
  const freq = new Map<string, number>();
  for (const raw of all) {
    let w = clean(raw);
    if (excluded.has(w) || (lang && (isStopword(w, lang) || EXTRA_STOP[lang].has(w)))) continue;
    w = w.replace(ELISION, '').replace(/'s$/u, '');
    if ([...w].length < 2 || !/\p{L}/u.test(w)) continue;
    if (excluded.has(w) || (lang && (isStopword(w, lang) || EXTRA_STOP[lang].has(w)))) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const max = Math.min(MAX_WORDS, Math.max(1, Math.floor(opts.maxWords) || 1));
  const items = [...freq]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'it'))
    .slice(0, max);
  return { lang, items, distinct: freq.size };
}

export interface PlacedWord extends WordCount {
  /** Centro della parola. */
  x: number;
  y: number;
  size: number;
  rotate: 0 | -90;
  color: string;
}

export interface Cloud {
  width: number;
  height: number;
  words: PlacedWord[];
  /** Parole che non hanno trovato posto. */
  skipped: number;
}

export interface LayoutOptions {
  shape: Shape;
  palette: Palette;
  rotation: Rotation;
  seed: number;
}

/** Larghezza di una parola al corpo dato. */
export type Measure = (word: string, size: number) => number;

/** Spostamento della linea di base dal centro, in frazioni del corpo. */
export const BASELINE = 0.3;

/**
 * Disposizione a spirale: le parole, dalla più frequente, partono vicino al centro e si allontanano finché
 * il loro rettangolo non tocca gli altri e sta nel disegno. Stesso seme e stesse parole: stessa nuvola.
 */
export function layoutCloud(items: readonly WordCount[], opts: LayoutOptions, measure: Measure): Cloud {
  const { width, height } = SHAPES[opts.shape];
  const { colors } = PALETTES[opts.palette];
  const rnd = prng(opts.seed);
  const boxes: { l: number; t: number; r: number; b: number }[] = [];
  const placed: PlacedWord[] = [];
  const top = items[0]?.count ?? 0;
  const low = items[items.length - 1]?.count ?? 0;
  const maxSize = Math.min(width, height) / 5;
  const minSize = maxSize / 8;
  const sizes = items.map((i) => minSize + (maxSize - minSize) * (top === low ? 0.5 : Math.sqrt((i.count - low) / (top - low))));
  // se i rettangoli occuperebbero più di metà del disegno, tutti i corpi si riducono insieme
  const area = items.reduce((sum, item, i) => sum + measure(item.word, sizes[i]) * sizes[i], 0);
  const scale = Math.min(1, Math.sqrt((width * height * 0.5) / Math.max(1, area)));
  const diagonal = Math.hypot(width, height);
  const ratio = width / height;

  for (const [index, item] of items.entries()) {
    const share = opts.rotation === 'many' ? 0.5 : opts.rotation === 'some' ? 0.2 : 0;
    const vertical = rnd() < share;
    const color = colors[Math.floor(rnd() * colors.length)];
    const phase = rnd() * Math.PI * 2;
    const turn = rnd() < 0.5 ? -1 : 1;

    let size = sizes[index] * scale;
    // una parola lunga si rimpicciolisce fino a stare nel disegno
    const room = (vertical ? height : width) * 0.9;
    const natural = measure(item.word, size);
    if (natural > room) size *= room / natural;
    const length = measure(item.word, size) + 4;
    const thick = size + 4;
    const w = vertical ? thick : length;
    const h = vertical ? length : thick;

    let found = false;
    for (let t = 0, radius = 0; radius < diagonal / 2; t += Math.max(0.05, 8 / (radius + 8))) {
      radius = 3 * t;
      const x = width / 2 + radius * Math.cos(phase + turn * t) * Math.max(1, ratio);
      const y = height / 2 + radius * Math.sin(phase + turn * t) * Math.max(1, 1 / ratio);
      const box = { l: x - w / 2, t: y - h / 2, r: x + w / 2, b: y + h / 2 };
      if (box.l < 0 || box.t < 0 || box.r > width || box.b > height) continue;
      if (boxes.some((o) => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t)) continue;
      boxes.push(box);
      placed.push({ ...item, x: round(x), y: round(y), size: round(size), rotate: vertical ? -90 : 0, color });
      found = true;
      break;
    }
  }
  return { width, height, words: placed, skipped: items.length - placed.length };
}

const round = (n: number): number => Math.round(n * 10) / 10;

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function transformOf(w: PlacedWord): string {
  return `translate(${w.x} ${w.y}) rotate(${w.rotate})`;
}

export function toSvg(cloud: Cloud, palette: Palette, font: Font, transparent: boolean): string {
  const { width, height } = cloud;
  const bg = transparent ? '' : `<rect width="${width}" height="${height}" fill="${PALETTES[palette].bg}"/>\n`;
  const texts = cloud.words
    .map((w) => `<text transform="${transformOf(w)}" y="${round(w.size * BASELINE)}" font-size="${w.size}" fill="${w.color}">${xml(w.word)}</text>`)
    .join('\n');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" ` +
    `font-family="${xml(FONTS[font])}" font-weight="700" text-anchor="middle">\n${bg}${texts}\n</svg>\n`
  );
}
