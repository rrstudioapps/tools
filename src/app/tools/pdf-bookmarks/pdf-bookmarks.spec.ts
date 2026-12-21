// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { PDFDict, PDFDocument, PDFHexString, PDFName } from 'pdf-lib';
import { pdfAllText } from '../pdf-common/testing/pdf-bytes';
import { Bookmark, MAX_BOOKMARKS, MAX_TITLE, moveBranch, normalizeLevels, readBookmarks, removeItem, shiftBranch, validateBookmarks, writeBookmarks } from './pdf-bookmarks';

async function blank(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  return doc.save();
}
const b = (title: string, page: number, level: number): Bookmark => ({ title, page, level });
const SAMPLE: Bookmark[] = [b('Introduzione', 1, 0), b('Capitolo 1', 2, 0), b('Sezione 1.1', 2, 1), b('Sezione 1.2', 3, 1), b('Dettaglio', 4, 2), b('Capitolo 2', 5, 0)];

/** Legge l'indice con pdf.js (lettore indipendente): titolo, pagina e rientro di ogni voce. */
async function outlineViaPdfjs(bytes: Uint8Array): Promise<{ title: string; page: number; level: number }[] | null> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: bytes.slice(), useWorkerFetch: false, verbosity: 0, disableFontFace: true });
  try {
    const doc = await task.promise;
    const outline = await doc.getOutline();
    if (!outline) return null;
    const out: { title: string; page: number; level: number }[] = [];
    const walk = async (nodes: typeof outline, level: number): Promise<void> => {
      for (const n of nodes) {
        const dest = n.dest as unknown[];
        out.push({ title: n.title, page: (await doc.getPageIndex(dest[0] as never)) + 1, level });
        await walk(n.items as typeof outline, level + 1);
      }
    };
    await walk(outline, 0);
    return out;
  } finally {
    await task.destroy();
  }
}

describe('scrittura e lettura dei segnalibri', () => {
  it('pdf.js legge titoli, pagine e gerarchia scritti da noi', async () => {
    const r = await writeBookmarks(await blank(5), SAMPLE);
    if (!r.ok) throw new Error('write');
    expect(await outlineViaPdfjs(r.bytes)).toEqual(SAMPLE.map((x) => ({ title: x.title, page: x.page, level: x.level })));
  });
  it('rilettura con la nostra lettura: stesse voci, nessuna saltata', async () => {
    const r = await writeBookmarks(await blank(5), SAMPLE);
    if (!r.ok) throw new Error('write');
    const info = await readBookmarks(r.bytes);
    expect(info).toMatchObject({ hasOutline: true, skipped: 0, pages: 5 });
    expect(info.items).toEqual(SAMPLE);
  });
  it('struttura degli oggetti: Count, First/Last, Prev/Next e Parent coerenti', async () => {
    const r = await writeBookmarks(await blank(5), SAMPLE);
    if (!r.ok) throw new Error('write');
    const doc = await PDFDocument.load(r.bytes);
    const root = doc.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    expect(root.get(PDFName.of('Count'))?.toString()).toBe('6');
    const first = root.lookup(PDFName.of('First'), PDFDict);
    expect(first.get(PDFName.of('Prev'))).toBeUndefined();
    expect(first.get(PDFName.of('Next'))).toBeDefined();
    expect(root.get(PDFName.of('Last'))).toBeDefined();
    // «Capitolo 1» ha due figli, uno dei quali ha un nipote: Count = 3
    const cap1 = first.lookup(PDFName.of('Next'), PDFDict);
    expect(cap1.get(PDFName.of('Count'))?.toString()).toBe('3');
    expect(doc.catalog.get(PDFName.of('PageMode'))?.toString()).toBe('/UseOutlines');
  });
  it('titoli con accenti, emoji e caratteri non latini sopravvivono', async () => {
    const list = [b('Perché è così? — «città»', 1, 0), b('日本語 🌸', 1, 1)];
    const r = await writeBookmarks(await blank(1), list);
    if (!r.ok) throw new Error('write');
    expect(await outlineViaPdfjs(r.bytes)).toEqual(list.map((x) => ({ ...x })));
    expect((await readBookmarks(r.bytes)).items).toEqual(list);
  });
  it('lista vuota toglie l\'indice esistente', async () => {
    const w = await writeBookmarks(await blank(5), SAMPLE);
    if (!w.ok) throw new Error('write');
    const r = await writeBookmarks(w.bytes, []);
    if (!r.ok) throw new Error('write');
    expect(await outlineViaPdfjs(r.bytes)).toBeNull();
    expect((await readBookmarks(r.bytes)).hasOutline).toBe(false);
  });
  it('sostituisce l\'indice esistente senza duplicarlo', async () => {
    const w = await writeBookmarks(await blank(5), SAMPLE);
    if (!w.ok) throw new Error('write');
    const r = await writeBookmarks(w.bytes, [b('Solo questo', 3, 0)]);
    if (!r.ok) throw new Error('write');
    expect(await outlineViaPdfjs(r.bytes)).toEqual([{ title: 'Solo questo', page: 3, level: 0 }]);
  });
  it('rifiuta pagina fuori dal documento, titolo vuoto e rientro impossibile', async () => {
    const src = await blank(2);
    expect(await writeBookmarks(src, [b('x', 3, 0)])).toEqual({ ok: false, error: { index: 0, kind: 'page' } });
    expect(await writeBookmarks(src, [b('x', 0, 0)])).toEqual({ ok: false, error: { index: 0, kind: 'page' } });
    expect(await writeBookmarks(src, [b('  ', 1, 0)])).toEqual({ ok: false, error: { index: 0, kind: 'title' } });
    expect(await writeBookmarks(src, [b('a', 1, 1)])).toEqual({ ok: false, error: { index: 0, kind: 'level' } });
    expect(await writeBookmarks(src, [b('a', 1, 0), b('b', 1, 2)])).toEqual({ ok: false, error: { index: 1, kind: 'level' } });
  });
});

describe('lettura di indici particolari', () => {
  /** Costruisce a mano un indice con: voce normale, voce con collegamento web, voce con destinazione con nome. */
  async function complex(): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const p1 = doc.addPage([200, 200]);
    const p2 = doc.addPage([200, 200]);
    const ctx = doc.context;
    const rootRef = ctx.nextRef();
    const [r1, r2, r3, r4] = [ctx.nextRef(), ctx.nextRef(), ctx.nextRef(), ctx.nextRef()];
    ctx.assign(r1, ctx.obj({ Title: PDFHexString.fromText('Normale'), Parent: rootRef, Dest: [p1.ref, PDFName.of('XYZ'), 0, 100, null], Next: r2 }));
    ctx.assign(r2, ctx.obj({ Title: PDFHexString.fromText('Sito'), Parent: rootRef, A: { S: 'URI', URI: 'https://example.org' }, Prev: r1, Next: r3 }));
    ctx.assign(r3, ctx.obj({ Title: PDFHexString.fromText('Con nome'), Parent: rootRef, Dest: 'capitolo', Prev: r2, Next: r4 }));
    ctx.assign(r4, ctx.obj({ Title: PDFHexString.fromText('Azione GoTo'), Parent: rootRef, A: { S: 'GoTo', D: [p2.ref, PDFName.of('Fit')] }, Prev: r3 }));
    ctx.assign(rootRef, ctx.obj({ Type: 'Outlines', First: r1, Last: r4, Count: 4 }));
    doc.catalog.set(PDFName.of('Outlines'), rootRef);
    doc.catalog.set(PDFName.of('Dests'), ctx.obj({ capitolo: [p2.ref, PDFName.of('Fit')] }));
    return doc.save();
  }
  it('importa Dest, GoTo e destinazioni con nome; conta le azioni non supportate', async () => {
    const info = await readBookmarks(await complex());
    expect(info.hasOutline).toBe(true);
    expect(info.skipped).toBe(1);
    expect(info.items).toEqual([b('Normale', 1, 0), b('Con nome', 2, 0), b('Azione GoTo', 2, 0)]);
  });
  it('PDF senza indice: lista vuota e hasOutline falso', async () => {
    expect(await readBookmarks(await blank(1))).toEqual({ items: [], hasOutline: false, skipped: 0, pages: 1 });
  });
  it('indice con un ciclo (Next verso se stesso) non blocca la lettura', async () => {
    const doc = await PDFDocument.create();
    const p = doc.addPage([100, 100]);
    const ctx = doc.context;
    const rootRef = ctx.nextRef();
    const r1 = ctx.nextRef();
    ctx.assign(r1, ctx.obj({ Title: PDFHexString.fromText('Giro'), Parent: rootRef, Dest: [p.ref, PDFName.of('Fit')], Next: r1 }));
    ctx.assign(rootRef, ctx.obj({ Type: 'Outlines', First: r1, Last: r1, Count: 1 }));
    doc.catalog.set(PDFName.of('Outlines'), rootRef);
    const info = await readBookmarks(await doc.save());
    expect(info.items).toEqual([b('Giro', 1, 0)]);
  });
});

describe('modifica della lista', () => {
  it('normalizeLevels: primo a 0, nessun salto di livello, negativi a 0', () => {
    expect(normalizeLevels([b('a', 1, 3), b('b', 1, 5), b('c', 1, -2)]).map((x) => x.level)).toEqual([0, 1, 0]);
  });
  it('validateBookmarks: troppe voci e titolo troppo lungo', () => {
    expect(validateBookmarks(Array.from({ length: MAX_BOOKMARKS + 1 }, () => b('x', 1, 0)), 1)).toEqual({ index: -1, kind: 'count' });
    expect(validateBookmarks([b('x'.repeat(MAX_TITLE + 1), 1, 0)], 1)).toEqual({ index: 0, kind: 'title' });
    expect(validateBookmarks([b('x'.repeat(MAX_TITLE), 1, 0)], 1)).toBeNull();
    expect(validateBookmarks([], 1)).toBeNull();
    expect(validateBookmarks([b('x', 1.5, 0)], 2)).toEqual({ index: 0, kind: 'page' });
  });
  it('moveBranch: sposta il capitolo con i suoi figli sopra e sotto', () => {
    const titles = (l: Bookmark[]): string[] => l.map((x) => x.title);
    expect(titles(moveBranch(SAMPLE, 5, -1))).toEqual(['Introduzione', 'Capitolo 2', 'Capitolo 1', 'Sezione 1.1', 'Sezione 1.2', 'Dettaglio']);
    expect(titles(moveBranch(SAMPLE, 1, 1))).toEqual(['Introduzione', 'Capitolo 2', 'Capitolo 1', 'Sezione 1.1', 'Sezione 1.2', 'Dettaglio']);
    // primo e ultimo fratello: nessuna modifica
    expect(moveBranch(SAMPLE, 0, -1)).toEqual(SAMPLE);
    expect(moveBranch(SAMPLE, 5, 1)).toEqual(SAMPLE);
    // un figlio non esce dal suo genitore
    expect(moveBranch(SAMPLE, 2, -1)).toEqual(SAMPLE);
    expect(moveBranch(SAMPLE, 3, 1)).toEqual(SAMPLE);
    expect(moveBranch(SAMPLE, 99, 1)).toEqual(SAMPLE);
  });
  it('shiftBranch: rientra solo se c\'è un fratello sopra; esce se non è al primo livello', () => {
    expect(shiftBranch(SAMPLE, 0, 1)).toEqual(SAMPLE);
    expect(shiftBranch(SAMPLE, 0, -1)).toEqual(SAMPLE);
    expect(shiftBranch(SAMPLE, 2, 1)).toEqual(SAMPLE); // già un livello sotto «Capitolo 1», sopra è a livello 0
    const indented = shiftBranch(SAMPLE, 1, 1); // «Capitolo 1» sotto «Introduzione», con i suoi figli
    expect(indented.map((x) => x.level)).toEqual([0, 1, 2, 2, 3, 0]);
    expect(validateBookmarks(indented, 5)).toBeNull();
    expect(shiftBranch(indented, 1, -1)).toEqual(SAMPLE);
  });
  it('removeItem: i figli salgono di un livello e la lista resta valida', () => {
    const r = removeItem(SAMPLE, 1);
    expect(r.map((x) => `${x.title}:${x.level}`)).toEqual(['Introduzione:0', 'Sezione 1.1:0', 'Sezione 1.2:0', 'Dettaglio:1', 'Capitolo 2:0']);
    expect(validateBookmarks(r, 5)).toBeNull();
    expect(removeItem([b('a', 1, 0)], 0)).toEqual([]);
    expect(removeItem(SAMPLE, -1)).toEqual(SAMPLE);
  });
});

describe('segnalibri tolti o sostituiti', () => {
  const hex = (t: string): string => PDFHexString.fromText(t).toString().slice(1, -1).toUpperCase();
  const has = (bytes: Uint8Array, t: string): boolean => pdfAllText(bytes).toUpperCase().includes(hex(t));
  it('non restano nel file come oggetti orfani', async () => {
    const first = await writeBookmarks(await blank(3), [{ title: 'Secret Chapter', page: 2, level: 0 }]);
    if (!first.ok) throw new Error('write');
    expect(has(first.bytes, 'Secret Chapter')).toBe(true);
    const removed = await writeBookmarks(first.bytes, []);
    if (!removed.ok) throw new Error('write');
    expect(has(removed.bytes, 'Secret Chapter')).toBe(false);
    const replaced = await writeBookmarks(first.bytes, [{ title: 'Public', page: 1, level: 0 }]);
    if (!replaced.ok) throw new Error('write');
    expect(has(replaced.bytes, 'Secret Chapter')).toBe(false);
    expect(has(replaced.bytes, 'Public')).toBe(true);
    expect((await readBookmarks(replaced.bytes)).items).toEqual([{ title: 'Public', page: 1, level: 0 }]);
  });
});
