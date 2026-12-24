// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  SHEETS, SHEET_IDS, computeLayout, cropRect, cutLines, effectiveDpi, mmToPt, mmToPx, setJpegDpi, sheetFileName,
  type LayoutInput,
} from './photo-print-sheet';

const base: LayoutInput = { sheet: '10x15', photoW: 35, photoH: 45, margin: 3, gap: 1, count: null };
const layoutOf = (i: Partial<LayoutInput>) => {
  const r = computeLayout({ ...base, ...i });
  if (!r.ok) throw new Error(r.error);
  return r.layout;
};

describe('photo-print-sheet: misure', () => {
  it('converte i millimetri in pixel a 300 dpi e in punti', () => {
    expect(mmToPx(25.4)).toBe(300);
    expect(mmToPx(35)).toBe(413);
    expect(mmToPx(45)).toBe(531);
    // A4 a 300 dpi: 2480 × 3508 (valori noti)
    expect([mmToPx(SHEETS.a4.w), mmToPx(SHEETS.a4.h)]).toEqual([2480, 3508]);
    // A4 in punti PDF: 595,28 × 841,89
    expect(mmToPt(210)).toBeCloseTo(595.28, 2);
    expect(mmToPt(297)).toBeCloseTo(841.89, 2);
  });
});

describe('photo-print-sheet: disposizione', () => {
  it('mette 8 fototessere sul 10×15 girando il foglio', () => {
    const l = layoutOf({});
    expect(l.landscape).toBe(true);
    expect([l.cols, l.rows, l.capacity]).toEqual([4, 2, 8]);
  });

  it('accetta una misura che entra esattamente', () => {
    const l = layoutOf({ margin: 5, gap: 0 });
    expect(l.capacity).toBe(8);
    expect(l.cells[0]).toEqual({ x: 5, y: 5, w: 35, h: 45 });
  });

  it('centra le foto e le tiene tutte dentro il foglio senza sovrapposizioni', () => {
    for (const sheet of SHEET_IDS) {
      const l = layoutOf({ sheet, photoW: 50, photoH: 50, margin: 4, gap: 2 });
      const last = l.cells[l.cells.length - 1];
      expect(l.cells[0].x).toBeCloseTo(l.sheetW - last.x - last.w, 9);
      for (const c of l.cells) {
        expect(c.x).toBeGreaterThanOrEqual(4 - 1e-9);
        expect(c.y + c.h).toBeLessThanOrEqual(l.sheetH - 4 + 1e-9);
      }
      if (l.cols > 1) expect(l.cells[1].x - l.cells[0].x).toBeCloseTo(52, 9);
    }
  });

  it('rispetta il numero di foto richiesto', () => {
    expect(layoutOf({ count: 3 }).cells).toHaveLength(3);
    for (const count of [0, 9, 2.5]) expect(computeLayout({ ...base, count })).toEqual({ ok: false, error: 'count' });
  });

  it('rifiuta misure fuori intervallo o che non entrano', () => {
    expect(computeLayout({ ...base, photoW: 5 })).toEqual({ ok: false, error: 'size' });
    expect(computeLayout({ ...base, photoH: NaN })).toEqual({ ok: false, error: 'size' });
    expect(computeLayout({ ...base, margin: -1 })).toEqual({ ok: false, error: 'space' });
    expect(computeLayout({ ...base, gap: 21 })).toEqual({ ok: false, error: 'space' });
    expect(computeLayout({ ...base, photoW: 120, photoH: 160 })).toEqual({ ok: false, error: 'noFit' });
  });

  it('linee di taglio: i bordi, senza doppioni quando le foto si toccano', () => {
    const { xs, ys } = cutLines(layoutOf({ margin: 5, gap: 0 }).cells);
    expect(xs).toEqual([5, 40, 75, 110, 145]);
    expect(ys).toEqual([5, 50, 95]);
  });
});

describe('photo-print-sheet: ritaglio', () => {
  it('prende il massimo ritaglio centrato con le proporzioni date', () => {
    expect(cropRect(2000, 1000, 1, 1, 50, 50)).toEqual({ x: 500, y: 0, w: 1000, h: 1000 });
    expect(cropRect(1000, 2000, 1, 1, 50, 100)).toEqual({ x: 0, y: 1000, w: 1000, h: 1000 });
  });

  it('applica lo zoom e limita i valori fuori scala', () => {
    expect(cropRect(1000, 1000, 1, 2, 0, 100)).toEqual({ x: 0, y: 500, w: 500, h: 500 });
    expect(cropRect(1000, 1000, 1, 99, -5, 500)).toEqual({ x: 0, y: 750, w: 250, h: 250 });
    expect(cropRect(1000, 1000, 1, NaN, 50, 50).w).toBe(1000);
  });

  it('calcola la risoluzione effettiva', () => {
    expect(effectiveDpi(300, 25.4)).toBe(300);
    expect(effectiveDpi(413, 35)).toBe(300);
  });
});

describe('photo-print-sheet: densità JPEG', () => {
  // intestazione JFIF con densità 1:1 senza unità, come quella prodotta dai canvas
  const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);

  it('aggiorna unità e densità nel segmento APP0 senza toccare il resto', () => {
    const out = setJpegDpi(jfif, 300);
    expect(out).toHaveLength(jfif.length);
    expect([...out.slice(13, 18)]).toEqual([1, 0x01, 0x2c, 0x01, 0x2c]);
    expect([...out.slice(20)]).toEqual([0xff, 0xd9]);
    expect(jfif[13]).toBe(0);
  });

  it('aggiunge APP0 se manca', () => {
    const out = setJpegDpi(new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x02, 0xff, 0xd9]), 300);
    expect([...out.slice(0, 11)]).toEqual([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
    expect([...out.slice(13, 18)]).toEqual([1, 0x01, 0x2c, 0x01, 0x2c]);
    expect([...out.slice(20)]).toEqual([0xff, 0xdb, 0x00, 0x02, 0xff, 0xd9]);
  });

  it('rifiuta ciò che non è un JPEG', () => {
    expect(() => setJpegDpi(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow('jpeg');
  });

  it('nome del file nella lingua', () => {
    expect(sheetFileName('it', '10x15', 'jpg')).toBe('foglio-foto-10x15.jpg');
    expect(sheetFileName('en', 'a4', 'pdf')).toBe('photo-sheet-a4.pdf');
  });
});
