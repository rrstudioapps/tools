// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString, type PDFObject } from 'pdf-lib';
import { openForEdit } from '../pdf-common/pdf-file';
import { pruneUnreachable } from '../pdf-common/pdf-prune';

/** Lettura e scrittura dei segnalibri (outline) di un PDF: pdf-lib non ha API, gli oggetti si scrivono a mano. */

export interface Bookmark {
  title: string;
  /** Pagina di destinazione, da 1. */
  page: number;
  /** Livello di rientro: 0 = primo livello. */
  level: number;
}

export const MAX_BOOKMARKS = 2000;
export const MAX_TITLE = 250;
const MAX_DEPTH = 32;

export interface BookmarkInfo {
  items: Bookmark[];
  /** Il file ha un indice (anche con voci che non sappiamo leggere). */
  hasOutline: boolean;
  /** Voci con azioni o destinazioni non supportate (collegamenti web, file esterni, destinazioni con nome irrisolvibili…): non importate. */
  skipped: number;
  pages: number;
}

export type BookmarkError = { index: number; kind: 'title' | 'page' | 'level' } | { index: -1; kind: 'count' };

const N = (s: string): PDFName => PDFName.of(s);

function textOf(o: PDFObject | undefined): string | null {
  return o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : null;
}

/** Cerca un nome nell'albero /Names/Dests (nodi con /Names o /Kids), con limite di profondità. */
function findNamedDest(doc: PDFDocument, name: string): PDFObject | undefined {
  const dests = doc.catalog.lookup(N('Dests'));
  if (dests instanceof PDFDict) {
    const v = dests.lookup(N(name));
    if (v) return v;
  }
  const tree = doc.catalog.lookupMaybe(N('Names'), PDFDict)?.lookupMaybe(N('Dests'), PDFDict);
  const walk = (node: PDFDict, depth: number): PDFObject | undefined => {
    if (depth > 16) return undefined;
    const names = node.lookupMaybe(N('Names'), PDFArray);
    if (names) {
      for (let i = 0; i + 1 < names.size(); i += 2) if (textOf(names.lookup(i)) === name) return names.lookup(i + 1);
    }
    const kids = node.lookupMaybe(N('Kids'), PDFArray);
    if (kids) {
      for (let i = 0; i < kids.size(); i++) {
        const k = kids.lookupMaybe(i, PDFDict);
        const r = k && walk(k, depth + 1);
        if (r) return r;
      }
    }
    return undefined;
  };
  return tree && walk(tree, 0);
}

/** Pagina (da 1) a cui punta una destinazione, o null se non si sa risolverla. */
function pageOfDest(doc: PDFDocument, dest: PDFObject | undefined, refs: PDFRef[], depth = 0): number | null {
  if (!dest || depth > 4) return null;
  if (dest instanceof PDFName || dest instanceof PDFString || dest instanceof PDFHexString) {
    const name = dest.decodeText();
    const target = findNamedDest(doc, name);
    const resolved = target instanceof PDFDict ? target.lookup(N('D')) : target;
    return pageOfDest(doc, resolved, refs, depth + 1);
  }
  if (dest instanceof PDFArray) {
    const first = dest.get(0);
    if (first instanceof PDFRef) {
      const i = refs.findIndex((r) => r.tag === first.tag);
      return i >= 0 ? i + 1 : null;
    }
  }
  return null;
}

/** Legge i segnalibri esistenti, in ordine di visita (profondità prima), con il livello di ciascuno. */
export async function readBookmarks(bytes: Uint8Array): Promise<BookmarkInfo> {
  const doc = await openForEdit(bytes);
  const refs = doc.getPages().map((p) => p.ref);
  const root = doc.catalog.lookupMaybe(N('Outlines'), PDFDict);
  const items: Bookmark[] = [];
  let skipped = 0;
  if (!root) return { items, hasOutline: false, skipped, pages: refs.length };
  const seen = new Set<PDFDict>();
  const visit = (first: PDFObject | undefined, level: number): void => {
    let node = first instanceof PDFRef ? doc.context.lookupMaybe(first, PDFDict) : undefined;
    while (node && !seen.has(node)) {
      seen.add(node);
      const title = textOf(node.lookup(N('Title')))?.trim() ?? '';
      let dest = node.lookup(N('Dest'));
      const action = node.lookupMaybe(N('A'), PDFDict);
      let supported = true;
      if (action) {
        const kind = action.lookup(N('S'));
        if (kind instanceof PDFName && kind.decodeText() === 'GoTo') dest = action.lookup(N('D'));
        else supported = false;
      }
      // una voce può non avere né Dest né A (solo un titolo che raggruppa): non si saprebbe dove portarla
      const page = supported ? pageOfDest(doc, dest, refs) : null;
      if (page === null || level >= MAX_DEPTH || items.length >= MAX_BOOKMARKS) skipped++;
      else items.push({ title: title.slice(0, MAX_TITLE) || '—', page, level });
      if (level < MAX_DEPTH) visit(node.get(N('First')), level + 1);
      const next = node.get(N('Next'));
      node = next instanceof PDFRef ? doc.context.lookupMaybe(next, PDFDict) : undefined;
    }
  };
  visit(root.get(N('First')), 0);
  // le voci figlie di una voce saltata finirebbero a un livello troppo profondo: si riallineano
  return { items: normalizeLevels(items), hasOutline: true, skipped, pages: refs.length };
}

/** Il primo livello è 0 e ogni voce può stare al massimo un livello sotto la precedente. */
export function normalizeLevels<T extends Bookmark>(items: readonly T[]): T[] {
  let prev = -1;
  return items.map((it) => {
    const level = Math.max(0, Math.min(Math.trunc(it.level) || 0, prev + 1));
    prev = level;
    return level === it.level ? it : { ...it, level };
  });
}

/** Primo errore della lista (titolo vuoto o troppo lungo, pagina fuori dal documento, rientro impossibile), o null. */
export function validateBookmarks(items: readonly Bookmark[], pages: number): BookmarkError | null {
  if (items.length > MAX_BOOKMARKS) return { index: -1, kind: 'count' };
  let prev = -1;
  for (let i = 0; i < items.length; i++) {
    const b = items[i];
    if (!b.title.trim() || b.title.length > MAX_TITLE) return { index: i, kind: 'title' };
    if (!Number.isInteger(b.page) || b.page < 1 || b.page > pages) return { index: i, kind: 'page' };
    if (!Number.isInteger(b.level) || b.level < 0 || b.level > prev + 1 || b.level >= MAX_DEPTH) return { index: i, kind: 'level' };
    prev = b.level;
  }
  return null;
}

/** Fine (esclusa) del ramo che comincia alla voce `i`: la voce e i suoi discendenti. */
export function branchEnd(items: readonly Bookmark[], i: number): number {
  let e = i + 1;
  while (e < items.length && items[e].level > items[i].level) e++;
  return e;
}

/** Sposta la voce con i suoi discendenti sopra (-1) o sotto (+1) il fratello vicino. Nessuna modifica se non c'è. */
export function moveBranch<T extends Bookmark>(items: readonly T[], i: number, dir: -1 | 1): T[] {
  if (i < 0 || i >= items.length) return [...items];
  const level = items[i].level;
  const end = branchEnd(items, i);
  if (dir === 1) {
    if (end >= items.length || items[end].level !== level) return [...items];
    const end2 = branchEnd(items, end);
    return [...items.slice(0, i), ...items.slice(end, end2), ...items.slice(i, end), ...items.slice(end2)];
  }
  let p = i - 1;
  while (p >= 0 && items[p].level > level) p--;
  if (p < 0 || items[p].level !== level) return [...items];
  return [...items.slice(0, p), ...items.slice(i, end), ...items.slice(p, i), ...items.slice(end)];
}

/** Rientra (+1) o esce (-1) la voce con i suoi discendenti. Nessuna modifica se il livello non è ammesso. */
export function shiftBranch<T extends Bookmark>(items: readonly T[], i: number, delta: -1 | 1): T[] {
  if (i < 0 || i >= items.length) return [...items];
  const level = items[i].level;
  if (delta === -1 && level === 0) return [...items];
  if (delta === 1 && (i === 0 || level > items[i - 1].level || level + 1 >= MAX_DEPTH)) return [...items];
  const end = branchEnd(items, i);
  return items.map((it, k) => (k >= i && k < end ? { ...it, level: it.level + delta } : it));
}

/** Elimina la voce; i suoi figli salgono di un livello (restano nell'indice). */
export function removeItem<T extends Bookmark>(items: readonly T[], i: number): T[] {
  if (i < 0 || i >= items.length) return [...items];
  const end = branchEnd(items, i);
  return normalizeLevels(items.filter((_, k) => k !== i).map((it, k) => (k >= i && k < end - 1 ? { ...it, level: it.level - 1 } : it)));
}

/**
 * Riscrive l'indice del PDF con la lista data (vuota = indice tolto). Tutte le voci sono aperte.
 * Struttura: /Outlines (First, Last, Count) → voci con Title, Parent, Prev, Next, First, Last, Count, Dest [pagina /Fit].
 */
export async function writeBookmarks(bytes: Uint8Array, items: readonly Bookmark[]): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; error: BookmarkError }> {
  const doc = await openForEdit(bytes);
  const pages = doc.getPageCount();
  const error = validateBookmarks(items, pages);
  if (error) return { ok: false, error };
  if (items.length === 0) {
    doc.catalog.delete(N('Outlines'));
    pruneUnreachable(doc); // le voci tolte non devono restare nel file come oggetti orfani
    return { ok: true, bytes: await doc.save() };
  }
  const ctx = doc.context;
  const pageRefs = doc.getPages().map((p) => p.ref);
  const rootRef = ctx.nextRef();
  const refs = items.map(() => ctx.nextRef());
  const parent: number[] = []; // indice del genitore (-1 = radice)
  const stack: number[] = [];
  items.forEach((b, i) => {
    stack.length = b.level;
    parent.push(b.level === 0 ? -1 : stack[b.level - 1]);
    stack[b.level] = i;
  });
  const children: number[][] = items.map(() => []);
  const top: number[] = [];
  parent.forEach((p, i) => (p < 0 ? top : children[p]).push(i));
  // voci visibili sotto una voce (tutte aperte): figli + loro discendenti
  const descendants = (i: number): number => children[i].reduce((n, c) => n + 1 + descendants(c), 0);

  items.forEach((b, i) => {
    const sibs = parent[i] < 0 ? top : children[parent[i]];
    const pos = sibs.indexOf(i);
    const d = ctx.obj({
      Title: PDFHexString.fromText(b.title.trim()),
      Parent: parent[i] < 0 ? rootRef : refs[parent[i]],
      Dest: [pageRefs[b.page - 1], N('Fit')],
    });
    if (pos > 0) d.set(N('Prev'), refs[sibs[pos - 1]]);
    if (pos < sibs.length - 1) d.set(N('Next'), refs[sibs[pos + 1]]);
    const kids = children[i];
    if (kids.length) {
      d.set(N('First'), refs[kids[0]]);
      d.set(N('Last'), refs[kids[kids.length - 1]]);
      d.set(N('Count'), PDFNumber.of(descendants(i)));
    }
    ctx.assign(refs[i], d);
  });
  const root = ctx.obj({ Type: 'Outlines', First: refs[top[0]], Last: refs[top[top.length - 1]], Count: items.length });
  ctx.assign(rootRef, root);
  doc.catalog.set(N('Outlines'), rootRef);
  if (!doc.catalog.has(N('PageMode'))) doc.catalog.set(N('PageMode'), N('UseOutlines'));
  pruneUnreachable(doc); // le voci dell'indice precedente non devono restare nel file
  return { ok: true, bytes: await doc.save() };
}
