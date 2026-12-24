// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Misure di somiglianza fra due testi e passaggi in comune. Tutto su punti di codice Unicode. */

/** Lunghezza massima di un testo. */
export const MAX_CHARS = 50_000;
/** Oltre questa lunghezza le misure carattere per carattere (tempo proporzionale al prodotto) non si calcolano. */
export const MAX_EDIT = 5000;
export const NGRAM_SIZES = [2, 3, 4, 5] as const;
export const PASSAGE_SIZES = [2, 3, 4, 5, 8] as const;

export interface NormalizeOptions {
  ignoreCase: boolean;
  collapseSpaces: boolean;
  ignorePunct: boolean;
}

export function normalize(text: string, o: NormalizeOptions): string {
  let t = text.normalize('NFC').replace(/\r\n?/g, '\n');
  if (o.ignoreCase) t = t.toLowerCase();
  if (o.ignorePunct) t = t.replace(/\p{P}+/gu, '');
  if (o.collapseSpaces) t = t.replace(/\s+/g, ' ').trim();
  return t;
}

function codes(s: string): Int32Array {
  return Int32Array.from(Array.from(s), (c) => c.codePointAt(0)!);
}

/** Distanza di modifica; con `transpose` due lettere vicine scambiate contano uno (variante ristretta, OSA). */
function editDistance(a: Int32Array, b: Int32Array, transpose: boolean): number {
  if (a.length < b.length) [a, b] = [b, a];
  const m = b.length;
  if (m === 0) return a.length;
  let before = new Int32Array(m + 1);
  let prev = new Int32Array(m + 1);
  let row = new Int32Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    row[0] = i;
    const ca = a[i - 1];
    for (let j = 1; j <= m; j++) {
      let d = prev[j - 1] + (ca === b[j - 1] ? 0 : 1);
      if (prev[j] + 1 < d) d = prev[j] + 1;
      if (row[j - 1] + 1 < d) d = row[j - 1] + 1;
      if (transpose && i > 1 && j > 1 && ca === b[j - 2] && a[i - 2] === b[j - 1] && before[j - 2] + 1 < d) d = before[j - 2] + 1;
      row[j] = d;
    }
    [before, prev, row] = [prev, row, before];
  }
  return prev[m];
}

export const levenshtein = (a: string, b: string): number => editDistance(codes(a), codes(b), false);
export const damerau = (a: string, b: string): number => editDistance(codes(a), codes(b), true);

/** 1 = identici, 0 = nessun carattere conservato. */
export function editSimilarity(distance: number, a: string, b: string): number {
  const max = Math.max(codes(a).length, codes(b).length);
  return max === 0 ? 1 : 1 - distance / max;
}

export function jaro(a: string, b: string): number {
  const s = codes(a);
  const t = codes(b);
  if (!s.length && !t.length) return 1;
  if (!s.length || !t.length) return 0;
  const window = Math.max(0, Math.floor(Math.max(s.length, t.length) / 2) - 1);
  const sHit = new Uint8Array(s.length);
  const tHit = new Uint8Array(t.length);
  let matches = 0;
  for (let i = 0; i < s.length; i++) {
    const end = Math.min(t.length - 1, i + window);
    for (let j = Math.max(0, i - window); j <= end; j++) {
      if (!tHit[j] && s[i] === t[j]) {
        sHit[i] = tHit[j] = 1;
        matches++;
        break;
      }
    }
  }
  if (!matches) return 0;
  let k = 0;
  let half = 0;
  for (let i = 0; i < s.length; i++) {
    if (!sHit[i]) continue;
    while (!tHit[k]) k++;
    if (s[i] !== t[k++]) half++;
  }
  return (matches / s.length + matches / t.length + (matches - half / 2) / matches) / 3;
}

/** Jaro-Winkler: premio al prefisso comune (fino a 4 caratteri, peso 0,1) solo se Jaro supera 0,7. */
export function jaroWinkler(a: string, b: string): number {
  const j = jaro(a, b);
  if (j <= 0.7) return j;
  const s = Array.from(a.slice(0, 8));
  const t = Array.from(b.slice(0, 8));
  let prefix = 0;
  while (prefix < 4 && prefix < s.length && s[prefix] === t[prefix]) prefix++;
  return j + prefix * 0.1 * (1 - j);
}

export interface Word {
  /** Posizione nel testo originale (unità UTF-16). */
  start: number;
  end: number;
  value: string;
}

export function words(text: string, ignoreCase: boolean): Word[] {
  const out: Word[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{N}\p{M}]+)*/gu)) {
    let value = m[0].normalize('NFC').replace(/’/g, "'");
    if (ignoreCase) value = value.toLowerCase();
    out.push({ start: m.index, end: m.index + m[0].length, value });
  }
  return out;
}

export function ngrams(text: string, n: number): string[] {
  const chars = Array.from(text);
  if (chars.length === 0) return [];
  // un testo più corto di n vale come un solo pezzo
  if (chars.length < n) return [text];
  return Array.from({ length: chars.length - n + 1 }, (_, i) => chars.slice(i, i + n).join(''));
}

/** Indice di Jaccard fra gli insiemi: elementi comuni diviso elementi totali. */
export function jaccard(a: readonly string[], b: readonly string[]): number {
  const x = new Set(a);
  const y = new Set(b);
  if (!x.size && !y.size) return 1;
  let common = 0;
  for (const v of x) if (y.has(v)) common++;
  return common / (x.size + y.size - common);
}

/** Coseno dell'angolo fra i vettori delle frequenze. */
export function cosine(a: readonly string[], b: readonly string[]): number {
  if (!a.length && !b.length) return 1;
  const count = (list: readonly string[]) => {
    const m = new Map<string, number>();
    for (const v of list) m.set(v, (m.get(v) ?? 0) + 1);
    return m;
  };
  const x = count(a);
  const y = count(b);
  let dot = 0;
  let nx = 0;
  let ny = 0;
  for (const [k, v] of x) {
    dot += v * (y.get(k) ?? 0);
    nx += v * v;
  }
  for (const v of y.values()) ny += v * v;
  return nx && ny ? Math.min(1, dot / Math.sqrt(nx * ny)) : 0;
}

export interface Segment {
  text: string;
  shared: boolean;
}

export interface Passages {
  a: Segment[];
  b: Segment[];
  /** Quota di parole di ciascun testo che sta in un passaggio comune. */
  coverA: number;
  coverB: number;
}

/** Parole che fanno parte di una sequenza di almeno `size` parole presente anche nell'altro testo. */
function covered(own: readonly Word[], other: readonly Word[], size: number): boolean[] {
  const key = (list: readonly Word[], i: number) => list.slice(i, i + size).map((w) => w.value).join(' ');
  const seen = new Set<string>();
  for (let i = 0; i + size <= other.length; i++) seen.add(key(other, i));
  const hit = new Array<boolean>(own.length).fill(false);
  for (let i = 0; i + size <= own.length; i++) if (seen.has(key(own, i))) hit.fill(true, i, i + size);
  return hit;
}

function segments(text: string, list: readonly Word[], hit: readonly boolean[]): Segment[] {
  const out: Segment[] = [];
  let from = 0;
  let i = 0;
  while (i < list.length) {
    if (!hit[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < list.length && hit[j + 1]) j++;
    if (list[i].start > from) out.push({ text: text.slice(from, list[i].start), shared: false });
    out.push({ text: text.slice(list[i].start, list[j].end), shared: true });
    from = list[j].end;
    i = j + 1;
  }
  if (from < text.length) out.push({ text: text.slice(from), shared: false });
  return out;
}

export function passages(a: string, b: string, size: number, ignoreCase: boolean): Passages {
  const x = words(a, ignoreCase);
  const y = words(b, ignoreCase);
  const hx = covered(x, y, size);
  const hy = covered(y, x, size);
  const share = (h: boolean[]) => (h.length ? h.filter(Boolean).length / h.length : 0);
  return { a: segments(a, x, hx), b: segments(b, y, hy), coverA: share(hx), coverB: share(hy) };
}

export interface Comparison {
  lengthA: number;
  lengthB: number;
  /** `null` quando i testi superano `MAX_EDIT`. */
  levenshtein: { distance: number; similarity: number } | null;
  damerau: { distance: number; similarity: number } | null;
  jaroWinkler: number | null;
  jaccardWords: number;
  jaccardNgrams: number;
  cosine: number;
  passages: Passages;
  identical: boolean;
}

export function compare(a: string, b: string, o: NormalizeOptions & { ngram: number; passage: number }): Comparison {
  a = a.slice(0, MAX_CHARS);
  b = b.slice(0, MAX_CHARS);
  const x = normalize(a, o);
  const y = normalize(b, o);
  const lengthA = Array.from(x).length;
  const lengthB = Array.from(y).length;
  const short = lengthA <= MAX_EDIT && lengthB <= MAX_EDIT;
  const edit = (f: (s: string, t: string) => number) => {
    if (!short) return null;
    const distance = f(x, y);
    return { distance, similarity: editSimilarity(distance, x, y) };
  };
  // le parole si leggono dall'originale: togliere la punteggiatura prima le incollerebbe («ciao,mondo»)
  const wa = words(a, o.ignoreCase).map((w) => w.value);
  const wb = words(b, o.ignoreCase).map((w) => w.value);
  return {
    lengthA,
    lengthB,
    levenshtein: edit(levenshtein),
    damerau: edit(damerau),
    jaroWinkler: short ? jaroWinkler(x, y) : null,
    jaccardWords: jaccard(wa, wb),
    jaccardNgrams: jaccard(ngrams(x, o.ngram), ngrams(y, o.ngram)),
    cosine: cosine(wa, wb),
    passages: passages(a, b, o.passage, o.ignoreCase),
    identical: x === y,
  };
}
