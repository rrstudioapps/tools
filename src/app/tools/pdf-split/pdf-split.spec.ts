// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { unzipSync } from 'fflate';
import { MB, partBuilder, partNames, planByBlank, planByBookmarks, splitBySize, splitPdf, zipParts } from './pdf-split';
import { writeBookmarks } from '../pdf-bookmarks/pdf-bookmarks';

/** PDF di n pagine; `weight` aggiunge a ogni pagina un flusso incomprimibile di quei byte. */
async function sample(n: number, weight = 0): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let seed = 7;
  for (let i = 0; i < n; i++) {
    const page = doc.addPage([200 + i, 300]);
    page.drawText(`p${i + 1}`, { x: 10, y: 10, font });
    if (weight) {
      const noise = new Uint8Array(weight);
      for (let k = 0; k < weight; k++) noise[k] = (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24;
      page.node.addContentStream(doc.context.register(doc.context.stream(noise)));
    }
  }
  return doc;
}
const widths = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth());

describe('piani di divisione', () => {
  it('segnalibri di primo livello, con pagine iniziali a parte e doppioni ignorati', () => {
    const items = [
      { title: 'B', page: 6, level: 0 },
      { title: 'A', page: 3, level: 0 },
      { title: 'figlio', page: 4, level: 1 },
      { title: 'A bis', page: 3, level: 0 },
    ];
    expect(planByBookmarks(items, 8)).toEqual([
      { from: 0, to: 1, title: null },
      { from: 2, to: 4, title: 'A' },
      { from: 5, to: 7, title: 'B' },
    ]);
    expect(planByBookmarks([], 5)).toEqual([]);
    expect(planByBookmarks([{ title: 'x', page: 9, level: 0 }], 5)).toEqual([]);
  });
  it('pagine vuote: separatrici tolte, anche consecutive o ai bordi', () => {
    expect(planByBlank([true, false, false, true, true, false, true])).toEqual([
      { from: 1, to: 2, title: null },
      { from: 5, to: 5, title: null },
    ]);
    expect(planByBlank([true, true])).toEqual([]);
    expect(planByBlank([false, false])).toEqual([{ from: 0, to: 1, title: null }]);
  });
});

describe('divisione per peso (misura simulata)', () => {
  const weights = [3, 3, 3, 10, 1, 1, 1, 1, 1];
  const build = async (from: number, to: number) => new Uint8Array(weights.slice(from, to + 1).reduce((a, b) => a + b, 0));

  it('riempie ogni parte al massimo e segnala la pagina troppo pesante', async () => {
    const r = await splitBySize(weights.length, 6, build);
    if (!r.ok) throw new Error(r.error);
    expect(r.parts.map((p) => [p.from, p.to, p.bytes.length, p.oversize])).toEqual([
      [0, 1, 6, false],
      [2, 2, 3, false],
      [3, 3, 10, true],
      [4, 8, 5, false],
    ]);
  });
  it('coincide con il riempimento avido per limiti diversi', async () => {
    for (let max = 1; max <= 26; max++) {
      const r = await splitBySize(weights.length, max, build);
      if (!r.ok) throw new Error(r.error);
      const expected: number[] = [];
      for (let i = 0; i < weights.length; ) {
        let j = i;
        let s = weights[i];
        while (j + 1 < weights.length && s + weights[j + 1] <= max) s += weights[++j];
        expected.push(j);
        i = j + 1;
      }
      expect(r.parts.map((p) => p.to), `max ${max}`).toEqual(expected);
    }
  });
  it('si può interrompere', async () => {
    expect(await splitBySize(3, 100, build, { cancelled: () => true })).toEqual({ ok: false, error: 'cancelled' });
  });
});

describe('divisione di PDF veri', () => {
  it('per peso: ogni parte salvata sta nel limite e non si perde nessuna pagina', async () => {
    const bytes = await (await sample(6, 60_000)).save();
    const r = await splitPdf(bytes, { mode: 'size', maxMb: 0.15 });
    if (!r.ok) throw new Error(r.error);
    expect(r.parts.length).toBe(3);
    for (const p of r.parts) expect(p.bytes.length).toBeLessThanOrEqual(0.15 * MB);
    expect((await Promise.all(r.parts.map((p) => widths(p.bytes)))).flat()).toEqual([200, 201, 202, 203, 204, 205]);
  });
  it('un link verso un\'altra parte non si porta dietro la pagina di arrivo', async () => {
    const doc = await sample(3, 40_000);
    const ctx = doc.context;
    const [p1, p2, p3] = doc.getPages();
    const link = (target: typeof p1) =>
      ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], P: p1.ref, A: { S: 'GoTo', D: [target.ref, 'Fit'] } }));
    const web = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 5, 5], A: { S: 'URI', URI: PDFString.of('https://example.org') } }));
    p1.node.set(PDFName.of('Annots'), ctx.obj([link(p3), link(p2), web]));
    const { build } = await partBuilder(await doc.save());
    const first = await build(0, 1);
    expect(first.length).toBeLessThan(100_000);
    const out = await PDFDocument.load(first);
    const annots = out.getPage(0).node.Annots()!;
    expect(annots.size()).toBe(2);
    const dest = (annots.lookup(0) as PDFDict).lookup(PDFName.of('Dest')) as PDFArray;
    expect(dest.get(0)).toBe(out.getPage(1).ref);
    expect((annots.lookup(1) as PDFDict).has(PDFName.of('A'))).toBe(true);
  });
  it('per segnalibri', async () => {
    const written = await writeBookmarks(await (await sample(5)).save(), [
      { title: 'Uno', page: 1, level: 0 },
      { title: 'Due', page: 4, level: 0 },
    ]);
    if (!written.ok) throw new Error('indice');
    const r = await splitPdf(written.bytes, { mode: 'bookmarks', maxMb: 1 });
    if (!r.ok) throw new Error(r.error);
    expect(r.parts.map((p) => [p.title, p.from, p.to])).toEqual([['Uno', 0, 2], ['Due', 3, 4]]);
    expect(await widths(r.parts[1].bytes)).toEqual([203, 204]);
  });
  it('per pagine vuote e casi senza risultato', async () => {
    const bytes = await (await sample(4)).save();
    const r = await splitPdf(bytes, { mode: 'blank', maxMb: 1 }, { blank: [false, true, false, false] });
    if (!r.ok) throw new Error(r.error);
    expect(r.parts.map((p) => [p.from, p.to])).toEqual([[0, 0], [2, 3]]);
    const none = { mode: 'blank', maxMb: 1 } as const;
    expect(await splitPdf(bytes, none, { blank: [false, false, false, false] })).toEqual({ ok: false, error: 'noSeparators' });
    expect(await splitPdf(bytes, none, { blank: [true, true, true, true] })).toEqual({ ok: false, error: 'allBlank' });
    expect(await splitPdf(bytes, { mode: 'bookmarks', maxMb: 1 })).toEqual({ ok: false, error: 'noBookmarks' });
    expect(await splitPdf(bytes, { mode: 'size', maxMb: 50 })).toEqual({ ok: false, error: 'single' });
    expect(await splitPdf(bytes, { mode: 'size', maxMb: 0 })).toEqual({ ok: false, error: 'maxMb' });
    expect(await splitPdf(bytes, { mode: 'size', maxMb: NaN })).toEqual({ ok: false, error: 'maxMb' });
  });
});

describe('nomi e ZIP', () => {
  const ranges = [
    { from: 0, to: 0, title: null },
    { from: 1, to: 1, title: 'Capitolo 1: a/b' },
    { from: 2, to: 2, title: 'x'.repeat(100) },
  ];
  const words = { part: 'parte', start: 'inizio' };
  it('numerati, con il titolo ripulito per i segnalibri', () => {
    expect(partNames('doc', ranges, 'size', words)).toEqual(['doc-parte-01.pdf', 'doc-parte-02.pdf', 'doc-parte-03.pdf']);
    const n = partNames('doc', ranges, 'bookmarks', words);
    expect(n.slice(0, 2)).toEqual(['doc-01-inizio.pdf', 'doc-02-Capitolo 1_ a_b.pdf']);
    expect(n[2]).toBe(`doc-03-${'x'.repeat(60)}.pdf`);
  });
  it('lo ZIP contiene i file con i loro byte', () => {
    const zip = unzipSync(zipParts(['a.pdf', 'b.pdf'], [1, 2].map((v) => ({ from: 0, to: 0, title: null, oversize: false, bytes: new Uint8Array([v]) }))));
    expect(Object.keys(zip)).toEqual(['a.pdf', 'b.pdf']);
    expect([...zip['b.pdf']]).toEqual([2]);
  });
});
