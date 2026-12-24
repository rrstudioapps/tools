// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, type PDFObject } from 'pdf-lib';
import { zipSync } from 'fflate';
import { safeFileName } from '../../shared/download';
import { openForEdit, PRODUCER } from '../pdf-common/pdf-file';
import { readBookmarks, type Bookmark } from '../pdf-bookmarks/pdf-bookmarks';
import { uniqueNames } from '../pdf-tools/pdf-names';

/**
 * Divisione di un PDF per segnalibri di primo livello, per peso massimo o per pagine vuote separatrici.
 * Le pagine si copiano con pdf-lib; prima si staccano i riferimenti ad altre pagine (link interni, /P delle note),
 * altrimenti ogni parte si porterebbe dietro il contenuto di tutto il documento.
 */

export type SplitMode = 'bookmarks' | 'size' | 'blank';

export const MB = 1024 * 1024;
export const MIN_MB = 0.1;
export const MAX_MB = 100;
export const MAX_PAGES = 1000;
export const MAX_PARTS = 500;
/** Somma massima dei pesi delle parti: risorse condivise ripetute in ogni parte possono far esplodere la memoria. */
export const MAX_TOTAL_BYTES = 500 * MB;
const MAX_TITLE_IN_NAME = 60;

/** Intervallo di pagine (indici da 0, estremi compresi); `title` solo per la divisione a segnalibri. */
export interface PageRange {
  from: number;
  to: number;
  title: string | null;
}

export interface SplitPart extends PageRange {
  bytes: Uint8Array;
  /** Solo divisione a peso: una pagina sola che supera già il limite. */
  oversize: boolean;
}

export type SplitError = 'pages' | 'noBookmarks' | 'noSeparators' | 'allBlank' | 'single' | 'tooMany' | 'tooBig' | 'maxMb' | 'cancelled';
export type SplitResult = { ok: true; parts: SplitPart[] } | { ok: false; error: SplitError };

/** Parti dai segnalibri di primo livello; le pagine prima del primo segnalibro formano una parte a sé. */
export function planByBookmarks(items: readonly Bookmark[], total: number): PageRange[] {
  const starts = new Map<number, string>();
  for (const b of items) {
    const i = b.page - 1;
    if (b.level === 0 && i >= 0 && i < total && !starts.has(i)) starts.set(i, b.title);
  }
  if (starts.size === 0) return [];
  const order = [...starts.keys()].sort((a, b) => a - b);
  const out: PageRange[] = order.map((from, k) => ({ from, to: (order[k + 1] ?? total) - 1, title: starts.get(from)! }));
  if (order[0] > 0) out.unshift({ from: 0, to: order[0] - 1, title: null });
  return out;
}

/** Parti fra una pagina separatrice e l'altra; le separatrici non finiscono in nessuna parte. */
export function planByBlank(blank: readonly boolean[]): PageRange[] {
  const out: PageRange[] = [];
  let from = -1;
  for (let i = 0; i <= blank.length; i++) {
    if (i < blank.length && !blank[i]) {
      if (from < 0) from = i;
    } else if (from >= 0) {
      out.push({ from, to: i - 1, title: null });
      from = -1;
    }
  }
  return out;
}

export interface SizeControl {
  onPage?: (done: number, total: number) => void;
  cancelled?: () => boolean;
}

/**
 * Parti il più lunghe possibile entro `maxBytes`. Il peso è quello del file salvato davvero (`build`): si raddoppia il
 * numero di pagine finché ci sta, poi si dimezza l'intervallo. La prima prova parte dalla lunghezza della parte precedente.
 */
export async function splitBySize(total: number, maxBytes: number, build: (from: number, to: number) => Promise<Uint8Array>, ctl: SizeControl = {}): Promise<SplitResult> {
  const parts: SplitPart[] = [];
  let guess = 1;
  let sum = 0;
  for (let from = 0; from < total; ) {
    const left = total - from;
    let fits = 0;
    let over = left + 1;
    let best: Uint8Array | null = null;
    let single: Uint8Array | null = null;
    let n = Math.min(guess, left);
    while (over - fits > 1) {
      if (ctl.cancelled?.()) return { ok: false, error: 'cancelled' };
      const bytes = await build(from, from + n - 1);
      if (n === 1) single = bytes;
      if (bytes.length <= maxBytes) {
        fits = n;
        best = bytes;
        n = over <= left ? Math.floor((fits + over) / 2) : Math.min(left, n * 2);
      } else {
        over = n;
        n = Math.max(1, Math.floor((fits + over) / 2));
      }
    }
    const count = Math.max(1, fits);
    const bytes = (best ?? single)!;
    parts.push({ from, to: from + count - 1, title: null, bytes, oversize: fits === 0 });
    sum += bytes.length;
    if (sum > MAX_TOTAL_BYTES) return { ok: false, error: 'tooBig' };
    from += count;
    guess = count;
    if (parts.length >= MAX_PARTS && from < total) return { ok: false, error: 'tooMany' };
    ctl.onPage?.(from, total);
  }
  return { ok: true, parts };
}

interface InnerLink {
  annot: number;
  target: number;
  /** Il resto della destinazione (tipo di vista e coordinate). */
  view: PDFObject[];
}

const N = (s: string): PDFName => PDFName.of(s);

/**
 * Modifica il documento di origine (usa e getta): toglie da pagine e note i riferimenti ad altre pagine e tiene a parte
 * i link interni, da ricollegare nelle parti che contengono anche la pagina di arrivo.
 */
function detachPageRefs(src: PDFDocument): InnerLink[][] {
  const pages = src.getPages();
  const index = new Map<string, number>(pages.map((p, i) => [p.ref.tag, i]));
  return pages.map((page) => {
    page.node.delete(N('B'));
    page.node.delete(N('AA'));
    const links: InnerLink[] = [];
    const annots = page.node.Annots();
    for (let j = 0; annots && j < annots.size(); j++) {
      const a = annots.lookup(j);
      if (!(a instanceof PDFDict)) continue;
      a.delete(N('P'));
      a.delete(N('AA'));
      const action = a.lookup(N('A'));
      const goTo = action instanceof PDFDict && action.lookup(N('S')) === N('GoTo');
      const dest = goTo ? (action as PDFDict).lookup(N('D')) : a.lookup(N('Dest'));
      // le destinazioni con nome non trascinano pagine: restano come sono (nella parte non funzionano)
      if (!(dest instanceof PDFArray) || dest.size() === 0) continue;
      const first = dest.get(0);
      const target = first instanceof PDFRef ? index.get(first.tag) : undefined;
      if (target !== undefined) links.push({ annot: j, target, view: dest.asArray().slice(1) });
      a.delete(N('Dest'));
      a.delete(N('A'));
    }
    return links;
  });
}

/** Prepara la copia delle parti: rende la funzione che crea il PDF con le pagine da `from` a `to`. */
export async function partBuilder(bytes: Uint8Array): Promise<{ total: number; build: (from: number, to: number) => Promise<Uint8Array> }> {
  const src = await openForEdit(bytes);
  const links = detachPageRefs(src);
  const { PDFDocument } = await import('pdf-lib');
  const build = async (from: number, to: number): Promise<Uint8Array> => {
    const out = await PDFDocument.create();
    out.setProducer(PRODUCER);
    out.setCreator(PRODUCER);
    const copied = await out.copyPages(src, Array.from({ length: to - from + 1 }, (_, k) => from + k));
    for (const p of copied) out.addPage(p);
    copied.forEach((page, k) => {
      const annots = page.node.Annots();
      if (!annots) return;
      // a ritroso, così togliere una nota non sposta gli indici ancora da trattare
      for (const link of [...links[from + k]].reverse()) {
        if (link.target >= from && link.target <= to) {
          const a = annots.lookup(link.annot, PDFDict);
          a.set(N('Dest'), out.context.obj([copied[link.target - from].ref, ...link.view]));
        } else annots.remove(link.annot);
      }
    });
    return out.save({ useObjectStreams: true });
  };
  return { total: src.getPageCount(), build };
}

export interface SplitOptions {
  mode: SplitMode;
  maxMb: number;
}

export interface SplitControl extends SizeControl {
  /** Solo divisione a pagine vuote: per ogni pagina dice se è un separatore. */
  blank?: readonly boolean[];
}

export async function splitPdf(bytes: Uint8Array, o: SplitOptions, ctl: SplitControl = {}): Promise<SplitResult> {
  if (o.mode === 'size' && !(o.maxMb >= MIN_MB && o.maxMb <= MAX_MB)) return { ok: false, error: 'maxMb' };
  const { total, build } = await partBuilder(bytes);
  if (total === 0 || total > MAX_PAGES) return { ok: false, error: 'pages' };

  if (o.mode === 'size') {
    const r = await splitBySize(total, Math.floor(o.maxMb * MB), build, ctl);
    return r.ok && r.parts.length < 2 ? { ok: false, error: 'single' } : r;
  }

  let plan: PageRange[];
  if (o.mode === 'bookmarks') {
    plan = planByBookmarks((await readBookmarks(bytes)).items, total);
    if (plan.length === 0) return { ok: false, error: 'noBookmarks' };
    if (plan.length === 1) return { ok: false, error: 'single' };
  } else {
    const blank = ctl.blank ?? [];
    if (!blank.some(Boolean)) return { ok: false, error: 'noSeparators' };
    plan = planByBlank(blank);
    if (plan.length === 0) return { ok: false, error: 'allBlank' };
  }
  if (plan.length > MAX_PARTS) return { ok: false, error: 'tooMany' };

  const parts: SplitPart[] = [];
  let sum = 0;
  for (const range of plan) {
    if (ctl.cancelled?.()) return { ok: false, error: 'cancelled' };
    const out = await build(range.from, range.to);
    sum += out.length;
    if (sum > MAX_TOTAL_BYTES) return { ok: false, error: 'tooBig' };
    parts.push({ ...range, bytes: out, oversize: false });
    ctl.onPage?.(range.to + 1, total);
  }
  return { ok: true, parts };
}

export interface NameWords {
  part: string;
  start: string;
}

/** «base-parte-01.pdf», oppure «base-01-Titolo.pdf» se le parti vengono dai segnalibri. Sempre distinti. */
export function partNames(base: string, parts: readonly PageRange[], mode: SplitMode, words: NameWords): string[] {
  const width = Math.max(2, String(parts.length).length);
  return uniqueNames(
    parts.map((p, i) => {
      const n = String(i + 1).padStart(width, '0');
      if (mode !== 'bookmarks') return `${base}-${words.part}-${n}.pdf`;
      const title = safeFileName((p.title ?? words.start).slice(0, MAX_TITLE_IN_NAME), words.part);
      return `${base}-${n}-${title}.pdf`;
    }),
  );
}

/** ZIP senza compressione: i PDF sono già compressi. */
export function zipParts(names: readonly string[], parts: readonly SplitPart[]): Uint8Array {
  return zipSync(Object.fromEntries(parts.map((p, i) => [names[i], p.bytes])), { level: 0 });
}
