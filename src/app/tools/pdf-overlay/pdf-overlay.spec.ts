// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFArray, PDFDocument, PDFRawStream, PDFStream, decodePDFRawStream, degrees, rgb } from 'pdf-lib';
import { buildOverlay, multiply, placement, targetPages, visibleBox, type Matrix, type OverlayOptions } from './pdf-overlay';

const apply = (m: Matrix, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]].map((v) => Math.round(v * 100) / 100 + 0);
const opts = (o: Partial<OverlayOptions> = {}): OverlayOptions => ({ layer: 'over', pages: 'all', fit: 'fit', stampPage: 1, ...o });

async function sample(n: number, size: [number, number] = [200, 300]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < n; i++) doc.addPage(size).drawRectangle({ x: 10, y: 10, width: 20, height: 20, color: rgb(0, 0, 0) });
  return doc.save();
}

/** Contenuto di ogni flusso della pagina, nell'ordine di disegno. */
function contents(doc: PDFDocument, i: number): string[] {
  const list = doc.getPage(i).node.Contents() as PDFArray;
  return list.asArray().map((_, k) => {
    const s = list.lookup(k, PDFStream) as PDFRawStream;
    return new TextDecoder().decode(decodePDFRawStream(s).decode());
  });
}

describe('pagine scelte e matrici', () => {
  it('tutte, la prima o le altre', () => {
    expect(targetPages(3, 'all')).toEqual([0, 1, 2]);
    expect(targetPages(3, 'first')).toEqual([0]);
    expect(targetPages(3, 'others')).toEqual([1, 2]);
    expect(targetPages(1, 'others')).toEqual([]);
  });
  it('composizione: prima m poi n', () => {
    expect(apply(multiply([2, 0, 0, 2, 0, 0], [1, 0, 0, 1, 10, 0]), 1, 1)).toEqual([12, 2]);
  });
  it('adatta mantenendo le proporzioni e centra; «al centro» non scala', () => {
    const base = { x: 0, y: 0, width: 200, height: 300 };
    const fit = placement(base, 0, 100, 100, 0, 'fit');
    expect([apply(fit, 0, 0), apply(fit, 100, 100)]).toEqual([[0, 50], [200, 250]]);
    const center = placement(base, 0, 100, 100, 0, 'center');
    expect([apply(center, 0, 0), apply(center, 100, 100)]).toEqual([[50, 100], [150, 200]]);
  });
  it('rispetta l\'origine del riquadro visibile', () => {
    expect(apply(placement({ x: 30, y: 40, width: 100, height: 100 }, 0, 100, 100, 0, 'fit'), 0, 0)).toEqual([30, 40]);
  });
  it('base ruotata di 90°: l\'angolo in basso a sinistra visibile è quello in basso a destra della pagina', () => {
    // pagina 200×300 che si vede 300×200: il timbro 300×200 la riempie tutta
    const m = placement({ x: 0, y: 0, width: 200, height: 300 }, 90, 300, 200, 0, 'fit');
    expect(apply(m, 0, 0)).toEqual([200, 0]);
    expect(apply(m, 300, 0)).toEqual([200, 300]);
    expect(apply(m, 0, 200)).toEqual([0, 0]);
  });
  it('base a 180° e 270°', () => {
    const base = { x: 0, y: 0, width: 200, height: 300 };
    expect(apply(placement(base, 180, 200, 300, 0, 'fit'), 0, 0)).toEqual([200, 300]);
    expect(apply(placement(base, 270, 300, 200, 0, 'fit'), 0, 0)).toEqual([0, 300]);
    expect(apply(placement(base, -90, 300, 200, 0, 'fit'), 0, 0)).toEqual([0, 300]);
  });
  it('rotazioni uguali si annullano', () => {
    for (const r of [0, 90, 180, 270]) {
      const m = placement({ x: 0, y: 0, width: 200, height: 300 }, r, 200, 300, r, 'fit');
      expect([apply(m, 0, 0), apply(m, 200, 300)], `rotazione ${r}`).toEqual([[0, 0], [200, 300]]);
    }
  });
  it('il riquadro visibile è la CropBox dentro la MediaBox', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([200, 300]);
    page.setCropBox(-10, 20, 100, 500);
    expect(visibleBox(page)).toEqual({ x: 0, y: 20, width: 90, height: 280 });
  });
});

describe('creazione del PDF', () => {
  const stampDraw = /\/Overlay\S* Do/;

  it('sopra: il timbro è l\'ultimo flusso; sotto: il primo', async () => {
    for (const layer of ['over', 'under'] as const) {
      const r = await buildOverlay(await sample(2), await sample(1, [100, 100]), opts({ layer }));
      if (!r.ok) throw new Error(r.error);
      const doc = await PDFDocument.load(r.bytes);
      for (const i of [0, 1]) {
        const c = contents(doc, i);
        const at = c.findIndex((s) => stampDraw.test(s));
        expect(at, layer).toBe(layer === 'over' ? c.length - 1 : 0);
        expect(c.filter((s) => stampDraw.test(s))).toHaveLength(1);
      }
    }
  });
  it('solo la prima, oppure tutte tranne la prima', async () => {
    const stamped = async (pages: 'first' | 'others') => {
      const r = await buildOverlay(await sample(3), await sample(1), opts({ pages }));
      if (!r.ok) throw new Error(r.error);
      const doc = await PDFDocument.load(r.bytes);
      expect(doc.getPageCount()).toBe(3);
      return [0, 1, 2].filter((i) => (doc.getPage(i).node.Contents() as PDFArray) && contents(doc, i).some((s) => stampDraw.test(s)));
    };
    expect(await stamped('first')).toEqual([0]);
    expect(await stamped('others')).toEqual([1, 2]);
  });
  it('anteprima: resta solo la prima pagina modificata, con la sua rotazione', async () => {
    const base = await PDFDocument.load(await sample(3));
    base.getPage(1).setRotation(degrees(90));
    const r = await buildOverlay(await base.save(), await sample(1), opts({ pages: 'others' }), true);
    if (!r.ok) throw new Error(r.error);
    const doc = await PDFDocument.load(r.bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getRotation().angle).toBe(90);
  });
  it('pagina di base senza contenuto', async () => {
    const empty = await PDFDocument.create();
    empty.addPage([100, 100]);
    const r = await buildOverlay(await empty.save(), await sample(1), opts({ layer: 'under' }));
    expect(r.ok).toBe(true);
  });
  it('errori', async () => {
    const one = await sample(1);
    expect(await buildOverlay(one, one, opts({ pages: 'others' }))).toEqual({ ok: false, error: 'noTarget' });
    for (const stampPage of [0, 2, 1.5, NaN]) expect(await buildOverlay(one, one, opts({ stampPage }))).toEqual({ ok: false, error: 'stampPage' });
    const empty = await PDFDocument.create();
    empty.addPage([100, 100]);
    expect(await buildOverlay(one, await empty.save({ addDefaultPage: false }), opts())).toEqual({ ok: false, error: 'blankStamp' });
  });
});
