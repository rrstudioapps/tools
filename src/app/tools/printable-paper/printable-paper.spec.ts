// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { unzlibSync } from 'fflate';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { buildPaperPdf } from './printable-paper-pdf';
import {
  CORNELL, DEFAULT_PAPER, PAPER_TYPES, PT_PER_MM, buildSheet, clipSegment, pageSize, pdfContent, svgPath, validate,
  type PaperOptions, type Segment,
} from './printable-paper';

const opts = (o: Partial<PaperOptions>): PaperOptions => ({ ...DEFAULT_PAPER, ...o });
const horizontals = (s: Segment[]) => s.filter((x) => x[1] === x[3]);
const verticals = (s: Segment[]) => s.filter((x) => x[0] === x[2]);
const length = ([x1, y1, x2, y2]: Segment) => Math.hypot(x2 - x1, y2 - y1);

describe('formati', () => {
  it('misure ISO 216 e Letter, anche in orizzontale', () => {
    expect(pageSize('a4', 'portrait')).toEqual([210, 297]);
    expect(pageSize('a3', 'landscape')).toEqual([420, 297]);
    expect(pageSize('a5', 'portrait')).toEqual([148, 210]);
    expect(pageSize('letter', 'portrait')).toEqual([215.9, 279.4]);
  });
});

describe('quadretti', () => {
  it('5 mm su A4 con margine 10: 38 × 55 quadretti interi e centrati', () => {
    const s = buildSheet(opts({})).layers[0].segments;
    const v = verticals(s);
    const h = horizontals(s);
    expect([v.length, h.length]).toEqual([39, 56]);
    expect(v[1][0] - v[0][0]).toBe(5);
    expect(h[1][1] - h[0][1]).toBe(5);
    expect([v[0][0], v[38][0]]).toEqual([10, 200]);
    expect([h[0][1], h[55][1]]).toEqual([11, 286]);
  });

  it('4 e 10 mm usano il proprio passo', () => {
    for (const [type, step] of [['grid4', 4], ['grid10', 10]] as const) {
      const v = verticals(buildSheet(opts({ type })).layers[0].segments);
      expect(v[1][0] - v[0][0]).toBe(step);
    }
  });
});

describe('righe', () => {
  it('rigatura A: quattro linee a 5 mm e 5 mm fino alla riga successiva', () => {
    const y = buildSheet(opts({ type: 'ruled-a' })).layers[0].segments.map((s) => s[1]);
    expect(y.length % 4).toBe(0);
    expect([y[1] - y[0], y[2] - y[1], y[3] - y[2], y[4] - y[3]]).toEqual([5, 5, 5, 5]);
    expect(y[0] - 10).toBeCloseTo(297 - 10 - y[y.length - 1], 5);
  });

  it('rigatura C: coppie di linee a 3 mm, 6 mm fra le coppie', () => {
    const y = buildSheet(opts({ type: 'ruled-c' })).layers[0].segments.map((s) => s[1]);
    expect([y[1] - y[0], y[2] - y[1]]).toEqual([3, 6]);
  });

  it('college a 7,1 mm, linee larghe quanto l’area utile', () => {
    const s = buildSheet(opts({ type: 'ruled-college' })).layers[0].segments;
    expect(s[1][1] - s[0][1]).toBeCloseTo(7.1, 5);
    expect([s[0][0], s[0][2]]).toEqual([10, 200]);
    expect(s[0][1]).toBeGreaterThanOrEqual(17.1);
    expect(s[s.length - 1][1]).toBeLessThanOrEqual(287);
  });
});

describe('puntinato, isometrico, millimetrata', () => {
  it('punti a distanza del passo, di lunghezza zero e dentro i margini', () => {
    const layer = buildSheet(opts({ type: 'dots' })).layers[0];
    expect(layer.segments.length).toBe(39 * 56);
    expect(layer.segments[1][0] - layer.segments[0][0]).toBe(5);
    expect(layer.segments.every((s) => length(s) === 0)).toBe(true);
    expect(layer.width).toBeCloseTo(0.6, 6);
  });

  it('isometrico: verticali a lato·√3/2, oblique a 30°, tutto dentro il riquadro', () => {
    const s = buildSheet(opts({ type: 'iso', spacing: 8 })).layers[0].segments;
    const v = verticals(s);
    expect(v[1][0] - v[0][0]).toBeCloseTo(8 * Math.sqrt(3) / 2, 5);
    const slanted = s.filter((x) => x[0] !== x[2]);
    expect(slanted.length).toBeGreaterThan(0);
    for (const [x1, y1, x2, y2] of slanted) expect(Math.abs((y2 - y1) / (x2 - x1))).toBeCloseTo(Math.tan(Math.PI / 6), 4);
    for (const [x1, y1, x2, y2] of s) {
      for (const x of [x1, x2]) expect(x >= 10 && x <= 200).toBe(true);
      for (const y of [y1, y2]) expect(y >= 10 && y <= 287).toBe(true);
    }
  });

  it('millimetrata: linee ogni 1 mm con 5 e 10 marcate, lati multipli di 10', () => {
    const [minor, mid, major] = buildSheet(opts({ type: 'millimetre' })).layers;
    // 190 × 270 mm
    expect(verticals(major.segments).length).toBe(20);
    expect(verticals(mid.segments).length).toBe(19);
    expect(verticals(minor.segments).length).toBe(152);
    expect([minor.width, mid.width, major.width]).toEqual([0.1, 0.2, 0.4]);
    expect(length(horizontals(major.segments)[0])).toBeCloseTo(190, 5);
  });
});

describe('pentagramma e Cornell', () => {
  it('pentagrammi di cinque linee a 2 mm', () => {
    const y = buildSheet(opts({ type: 'music' })).layers[0].segments.map((s) => s[1]);
    expect(y.length % 5).toBe(0);
    expect(y[4] - y[0]).toBeCloseTo(8, 5);
    expect(y[5] - y[4]).toBeCloseTo(12, 5);
  });

  it('Cornell: colonna di 63,5 mm e sintesi di 50,8 mm', () => {
    const [lines, frame] = buildSheet(opts({ type: 'cornell' })).layers;
    expect(frame.segments[0][1]).toBeCloseTo(287 - CORNELL.summary, 5);
    expect(frame.segments[1][0]).toBeCloseTo(10 + CORNELL.cue, 5);
    expect(lines.segments.every((s) => s[0] === 73.5 && s[1] < 287 - CORNELL.summary)).toBe(true);
  });
});

describe('limiti', () => {
  it('rifiuta valori fuori intervallo o non numerici', () => {
    expect(validate(opts({ weight: 0 }))).toEqual(['weight']);
    expect(validate(opts({ margin: 41 }))).toEqual(['margin']);
    expect(validate(opts({ pages: 1.5 }))).toEqual(['pages']);
    expect(validate(opts({ pages: 101 }))).toEqual(['pages']);
    expect(validate(opts({ type: 'dots', spacing: Number.NaN }))).toEqual(['spacing']);
    expect(validate(opts({ type: 'grid5', spacing: Number.NaN }))).toEqual([]);
  });

  it('ogni tipo disegna qualcosa su ogni formato, anche con il margine massimo', () => {
    for (const type of PAPER_TYPES) {
      for (const format of ['a4', 'a5', 'a3', 'letter'] as const) {
        expect(buildSheet(opts({ type, format, margin: 40 })).layers.length, `${type} ${format}`).toBeGreaterThan(0);
      }
    }
  });

  it('clipSegment taglia o scarta', () => {
    const box = { x: 0, y: 0, w: 10, h: 10 };
    expect(clipSegment([-5, 5, 15, 5], box)).toEqual([0, 5, 10, 5]);
    expect(clipSegment([-5, 20, 15, 20], box)).toBeNull();
    expect(clipSegment([-5, -5, 0, 0], box)).toBeNull();
  });
});

describe('uscita', () => {
  it('path SVG e flusso PDF in punti, con l’asse y capovolto', () => {
    expect(svgPath([[1, 2, 3, 4]])).toBe('M1 2L3 4');
    const c = pdfContent({ width: 210, height: 297, layers: [{ width: 25.4, segments: [[0, 0, 25.4, 0]] }] }, '#ff0000');
    expect(c).toBe(`1 0 0 RG\n1 J\n72 w\n0 ${Math.round(297 * PT_PER_MM * 10000) / 10000} m 72 ${Math.round(297 * PT_PER_MM * 10000) / 10000} l\nS`);
  });

  it('il PDF ha le pagine chieste, della misura giusta, con linee a 5 mm', async () => {
    const doc = await PDFDocument.load(await buildPaperPdf(opts({ pages: 3 }), 'prova'));
    expect(doc.getPageCount()).toBe(3);
    const page = doc.getPage(2);
    expect(page.getWidth()).toBeCloseTo(210 * PT_PER_MM, 3);
    expect(page.getHeight()).toBeCloseTo(297 * PT_PER_MM, 3);
    const stream = page.node.lookup(PDFName.of('Contents')) as PDFRawStream;
    const text = new TextDecoder().decode(unzlibSync(stream.getContents()));
    const xs = [...text.matchAll(/^([\d.]+) [\d.]+ m \1 [\d.]+ l$/gm)].map((m) => Number(m[1]));
    expect(xs.length).toBe(39);
    expect((xs[1] - xs[0]) / PT_PER_MM).toBeCloseTo(5, 3);
  });

  it('opzioni non valide: nessun PDF', async () => {
    await expect(buildPaperPdf(opts({ pages: 0 }), 'x')).rejects.toThrow();
  });
});
