// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, degrees } from 'pdf-lib';
import { DEFAULTS, MM, PAPERS, buildPoster, jpegOrientation, pdfPageSize, planPoster, sheetsFor, type Plan, type PosterOptions } from './pdf-poster';

const opts = (p: Partial<PosterOptions> = {}): PosterOptions => ({ ...DEFAULTS, ...p });
const plan = (w: number, h: number, p: Partial<PosterOptions> = {}): Plan => {
  const r = planPoster(w, h, opts(p));
  if (!r.ok) throw new Error(r.error);
  return r.plan;
};
const error = (p: Partial<PosterOptions>, w = 595, h = 842) => {
  const r = planPoster(w, h, opts(p));
  return r.ok ? null : r.error;
};
const label = (n: number, total: number) => `${n}/${total}`;
const onePage = async (rotation = 0) => {
  const d = await PDFDocument.create();
  const p = d.addPage([300, 500]);
  p.drawRectangle({ x: 10, y: 10, width: 100, height: 100 });
  p.setRotation(degrees(rotation));
  return new Uint8Array(await d.save());
};
// PNG 1×1
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEGwAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

describe('disposizione dei fogli', () => {
  it('quanti fogli servono con la sovrapposizione', () => {
    expect(sheetsFor(100, 100, 10)).toBe(1);
    expect(sheetsFor(101, 100, 10)).toBe(2);
    expect(sheetsFor(190, 100, 10)).toBe(2);
    expect(sheetsFor(191, 100, 10)).toBe(3);
  });

  it('a griglia: la composizione tiene conto di margini e sovrapposizione e il poster è centrato', () => {
    const p = plan(595, 842, { orientation: 'portrait', cols: 3, rows: 2 });
    expect(p.areaWidth).toBeCloseTo(PAPERS.A4[0] - 20 * MM, 3);
    expect(p.width).toBeCloseTo(3 * p.areaWidth - 2 * 10 * MM, 3);
    expect(p.height).toBeCloseTo(2 * p.areaHeight - 10 * MM, 3);
    expect(p.scale).toBeCloseTo(Math.min(p.width / 595, p.height / 842), 9);
    expect(p.poster.x * 2 + p.poster.width).toBeCloseTo(p.width, 6);
    expect(p.poster.y * 2 + p.poster.height).toBeCloseTo(p.height, 6);
    expect(p.tiles[1].x).toBeCloseTo(p.areaWidth - 10 * MM, 6);
  });

  it('i fogli coprono tutto il poster senza buchi', () => {
    for (const scale of [100, 173, 250, 400]) {
      const p = plan(700, 500, { mode: 'scale', scale });
      const xs = [...new Set(p.tiles.map((t) => t.x))].sort((a, b) => a - b);
      expect(xs[0]).toBeLessThanOrEqual(p.poster.x + 0.02);
      expect(xs[xs.length - 1] + p.areaWidth).toBeGreaterThanOrEqual(p.poster.x + p.poster.width - 0.02);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(p.areaWidth - p.overlap, 6);
    }
  });

  it('i fogli vuoti di una griglia sproporzionata non vengono prodotti', () => {
    const p = plan(1000, 100, { orientation: 'portrait', cols: 3, rows: 3 });
    expect(p.blank).toBeGreaterThan(0);
    expect(p.tiles.length + p.blank).toBe(9);
    expect(p.tiles.every((t) => t.row === 1)).toBe(true);
  });

  it('orientamento automatico: meno fogli a scala, poster più grande a griglia', () => {
    expect(plan(700, 400, { mode: 'scale', scale: 100 }).landscape).toBe(true);
    expect(plan(400, 700, { mode: 'scale', scale: 100 }).landscape).toBe(false);
    expect(plan(1600, 900, { cols: 2, rows: 2 }).landscape).toBe(true);
    expect(plan(900, 1600, { cols: 2, rows: 2 }).landscape).toBe(false);
  });

  it('rifiuta i valori fuori dai limiti', () => {
    expect(error({ cols: 0 })).toBe('grid');
    expect(error({ rows: 11 })).toBe('grid');
    expect(error({ cols: 1.5 })).toBe('grid');
    expect(error({ mode: 'scale', scale: 5 })).toBe('scale');
    expect(error({ mode: 'scale', scale: NaN })).toBe('scale');
    expect(error({ marginMm: -1 })).toBe('margin');
    expect(error({ marginMm: 31 })).toBe('margin');
    expect(error({ overlapMm: 51 })).toBe('overlap');
    expect(error({ mode: 'scale', scale: 2000 }, 2000, 2000)).toBe('tooMany');
    expect(error({ cols: 10, rows: 10 })).toBeNull();
    expect(error({}, 0, 10)).toBe('source');
  });
});

describe('PDF prodotto', () => {
  it('una pagina per foglio, del formato scelto, dall\'immagine', async () => {
    const p = plan(100, 100, { orientation: 'portrait', paper: 'A3' });
    const bytes = await buildPoster({ kind: 'png', bytes: PNG, width: 1, height: 1 }, p, opts(), label);
    const out = await PDFDocument.load(bytes);
    expect(out.getPageCount()).toBe(p.tiles.length);
    expect(out.getPage(0).getWidth()).toBeCloseTo(PAPERS.A3[0], 2);
    expect(out.getPage(0).getHeight()).toBeCloseTo(PAPERS.A3[1], 2);
  });

  it('da una pagina PDF ruotata usa le misure come si vedono', async () => {
    const bytes = await onePage(90);
    expect(await pdfPageSize(bytes, 0)).toEqual({ width: 500, height: 300 });
    const p = plan(500, 300, { mode: 'scale', scale: 300 });
    const out = await PDFDocument.load(await buildPoster({ kind: 'pdf', bytes, page: 0 }, p, opts({ marginMm: 0, labels: true }), label));
    expect(out.getPageCount()).toBe(p.tiles.length);
  });
});

describe('orientamento EXIF', () => {
  const jpeg = (orientation: number, little: boolean) => {
    const b = new Uint8Array(40);
    const v = new DataView(b.buffer);
    v.setUint32(0, 0xffd8ffe1);
    v.setUint16(4, 34);
    v.setUint32(6, 0x45786966);
    v.setUint16(12, little ? 0x4949 : 0x4d4d);
    v.setUint16(14, 42, little);
    v.setUint32(16, 8, little);
    v.setUint16(20, 1, little);
    v.setUint16(22, 0x0112, little);
    v.setUint16(24, 3, little);
    v.setUint32(26, 1, little);
    v.setUint16(30, orientation, little);
    return b;
  };
  it('legge il tag 0x0112 nei due ordini di byte', () => {
    expect(jpegOrientation(jpeg(6, true))).toBe(6);
    expect(jpegOrientation(jpeg(3, false))).toBe(3);
  });
  it('senza EXIF, con valori assurdi o con file troncato vale 1', () => {
    expect(jpegOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBe(1);
    expect(jpegOrientation(jpeg(9, true))).toBe(1);
    expect(jpegOrientation(jpeg(6, true).slice(0, 24))).toBe(1);
    expect(jpegOrientation(PNG)).toBe(1);
  });
});
