// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Confronto di due PDF: abbinamento delle pagine, testo e pixel. Logica pura, senza pdf.js né DOM. */
import { DEFAULT_OPTIONS, computeDiff, toUnifiedDiff, type DiffModel } from '../text-diff/diff-core';

export const MAX_PDF_BYTES = 100 * 1024 * 1024;
export const MAX_PAGES = 500;
export const THRESHOLDS = [8, 32, 96] as const;
export const VIEWS = ['diff', 'overlay', 'side'] as const;
export const ALIGNS = ['auto', 'number'] as const;
export type View = (typeof VIEWS)[number];
export type Align = (typeof ALIGNS)[number];

/** Somiglianza minima (0-1) perché due pagine siano considerate la stessa. */
const MIN_SIMILARITY = 0.3;

/** Una pagina è l'elenco delle sue righe di testo. */
export type PageText = readonly string[];

/** Coppia di pagine (indici da 0); `null` = la pagina non c'è in quel documento. */
export interface Pair {
  a: number | null;
  b: number | null;
}

export type Status = 'added' | 'removed' | 'text' | 'visual' | 'same' | 'pending';

function wordCounts(page: PageText): { counts: Map<string, number>; total: number } {
  const counts = new Map<string, number>();
  let total = 0;
  for (const line of page) {
    for (const w of line.toLowerCase().split(/\s+/)) {
      if (!w) continue;
      counts.set(w, (counts.get(w) ?? 0) + 1);
      total++;
    }
  }
  return { counts, total };
}

type Words = ReturnType<typeof wordCounts>;

/** Coefficiente di Dice sulle parole. Due pagine senza testo (es. scansioni) valgono 0,5: si abbinano in ordine. */
function dice(a: Words, b: Words): number {
  if (!a.total && !b.total) return 0.5;
  let common = 0;
  for (const [w, n] of a.counts) common += Math.min(n, b.counts.get(w) ?? 0);
  return (2 * common) / (a.total + b.total);
}

export const similarity = (a: PageText, b: PageText): number => dice(wordCounts(a), wordCounts(b));

/**
 * Abbina le pagine. `number`: pagina 1 con pagina 1 e così via. `auto`: allineamento che massimizza la somiglianza
 * del testo (così una pagina inserita non fa risultare diverse tutte le successive); un tratto rimasto spaiato con lo
 * stesso numero di pagine dai due lati è riscrittura sul posto e viene abbinato in ordine.
 */
export function alignPages(a: readonly PageText[], b: readonly PageText[], mode: Align): Pair[] {
  if (mode === 'number') {
    return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({ a: i < a.length ? i : null, b: i < b.length ? i : null }));
  }
  const wa = a.map(wordCounts);
  const wb = b.map(wordCounts);
  const n = a.length;
  const m = b.length;
  const sim = wa.map((x) => wb.map((y) => dice(x, y)));
  const score = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const s = sim[i][j];
      const pair = s > MIN_SIMILARITY ? score[i + 1][j + 1] + s : -1;
      score[i][j] = Math.max(score[i + 1][j], score[i][j + 1], pair);
    }
  }
  const out: Pair[] = [];
  let gapA: number[] = [];
  let gapB: number[] = [];
  const flush = () => {
    if (gapA.length === gapB.length) gapA.forEach((x, k) => out.push({ a: x, b: gapB[k] }));
    else {
      for (const x of gapA) out.push({ a: x, b: null });
      for (const y of gapB) out.push({ a: null, b: y });
    }
    gapA = [];
    gapB = [];
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && sim[i][j] > MIN_SIMILARITY && score[i][j] === score[i + 1][j + 1] + sim[i][j]) {
      flush();
      out.push({ a: i++, b: j++ });
    } else if (i < n && (j >= m || score[i][j] === score[i + 1][j])) gapA.push(i++);
    else gapB.push(j++);
  }
  flush();
  return out;
}

export function textDiff(a: PageText, b: PageText, ignoreCase: boolean): DiffModel {
  return computeDiff(a.join('\n'), b.join('\n'), { ...DEFAULT_OPTIONS, ignoreWhitespace: true, ignoreBlank: true, ignoreCase });
}

/** `visual`: esito del confronto delle immagini, `undefined` finché non è stato fatto. */
export function pairStatus(pair: Pair, textSame: boolean, visual: boolean | undefined): Status {
  if (pair.a === null) return 'added';
  if (pair.b === null) return 'removed';
  if (!textSame) return 'text';
  if (visual === undefined) return 'pending';
  return visual ? 'visual' : 'same';
}

/** Scala comune alle due pagine, così le differenze di formato restano visibili; al più 2 pixel per punto. */
export function commonScale(sizes: readonly { width: number; height: number }[], maxSide: number): number {
  const side = Math.max(1, ...sizes.flatMap((s) => [s.width, s.height]));
  return Math.min(2, maxSide / side);
}

/**
 * Confronta due immagini RGBA delle stesse dimensioni. Un pixel è diverso se un canale differisce più di `threshold`.
 * Se c'è `out`, vi scrive la seconda immagine sbiadita con i pixel diversi in rosso pieno. Rende i pixel diversi.
 */
export function diffPixels(a: Uint8ClampedArray, b: Uint8ClampedArray, threshold: number, out?: Uint8ClampedArray): number {
  if (a.length !== b.length) throw new RangeError('size');
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const diff = Math.abs(a[i] - b[i]) > threshold || Math.abs(a[i + 1] - b[i + 1]) > threshold || Math.abs(a[i + 2] - b[i + 2]) > threshold;
    if (diff) changed++;
    if (!out) continue;
    const grey = 170 + (b[i] * 0.299 + b[i + 1] * 0.587 + b[i + 2] * 0.114) / 3;
    out[i] = diff ? 214 : grey;
    out[i + 1] = diff ? 0 : grey;
    out[i + 2] = diff ? 60 : grey;
    out[i + 3] = 255;
  }
  return changed;
}

/** Percentuale leggibile: mai «0%» se qualcosa è cambiato. */
export function formatPercent(changed: number, total: number, locale: string): string {
  const f = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  const ratio = total ? changed / total : 0;
  return changed > 0 && ratio < 0.0001 ? `< ${f.format(0.0001)}` : f.format(ratio);
}

/** Rapporto testuale: intestazione di ogni coppia non identica e, per il testo, il formato di `diff -u`. */
export function buildReport(
  pairs: readonly Pair[],
  a: readonly PageText[],
  b: readonly PageText[],
  statuses: readonly Status[],
  ignoreCase: boolean,
  heading: (pair: Pair, status: Status) => string,
  nothing: string,
): string {
  const parts: string[] = [];
  pairs.forEach((p, i) => {
    const status = statuses[i];
    if (status === 'same') return;
    const left = p.a === null ? [] : a[p.a];
    const right = p.b === null ? [] : b[p.b];
    const diff = toUnifiedDiff(textDiff(left, right, ignoreCase), `a/${p.a === null ? '-' : p.a + 1}`, `b/${p.b === null ? '-' : p.b + 1}`);
    parts.push(`== ${heading(p, status)}\n${diff}`);
  });
  return (parts.length ? parts.join('\n') : nothing + '\n');
}
