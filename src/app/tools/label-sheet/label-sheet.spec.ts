// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument } from 'pdf-lib';
import {
  APPROX_METRICS, MAX_LABELS, PAGES, TEMPLATES, headerNames, labelOrigin, labelsFromRows, layoutLabel, parseList,
  placeLabels, validateSheet, type Bars, type Sheet, type Style,
} from './label-sheet';
import { buildLabelPdf, loadMetrics } from './label-sheet-pdf';

const style: Style = { fontSize: 10, align: 'left', boldFirst: false, padding: 3, code: 'none' };
const bars: Bars = () => '11010010000'.repeat(5);
const size = { w: 70, h: 37 };

describe('fogli', () => {
  it('i modelli stanno nel foglio e hanno il numero di etichette dichiarato', () => {
    for (const [id, s] of Object.entries(TEMPLATES)) {
      expect(validateSheet(s)).toEqual([]);
      expect(s.cols * s.rows).toBe(Number(id.split('-')[1]));
    }
  });
  it('i modelli sono centrati in verticale', () => {
    for (const s of Object.values(TEMPLATES)) {
      const bottom = PAGES[s.page].h - (s.top + s.rows * s.h + (s.rows - 1) * s.gapY);
      expect(bottom).toBeCloseTo(s.top, 5);
    }
  });
  it('rifiuta griglie non valide', () => {
    const base: Sheet = TEMPLATES['a4-24'];
    expect(validateSheet({ ...base, cols: 0 })).toEqual(['grid']);
    expect(validateSheet({ ...base, rows: 1.5 })).toEqual(['grid']);
    expect(validateSheet({ ...base, w: Number.NaN })).toEqual(['size']);
    expect(validateSheet({ ...base, left: -1 })).toEqual(['margin']);
    expect(validateSheet({ ...base, cols: 4 })).toEqual(['width']);
    expect(validateSheet({ ...base, rows: 9 })).toEqual(['height']);
  });
  it('calcola l’angolo di un’etichetta con spazi e correzione', () => {
    const o = labelOrigin(TEMPLATES['a4-21'], 2, 1, 0.5, -1);
    expect(o.x).toBeCloseTo(7.2 + 2 * 66 + 0.5);
    expect(o.y).toBeCloseTo(15.15 + 38.1 - 1);
  });
});

describe('dati', () => {
  it('una per riga con | per andare a capo, righe vuote ignorate', () => {
    expect(parseList('A | b\r\n\r\n  C  \n|', 'lines')).toEqual([{ lines: ['A', 'b'], code: 'A' }, { lines: ['C'], code: 'C' }]);
  });
  it('a blocchi separati da righe vuote', () => {
    expect(parseList('\nA\nb\n \n\nC', 'blocks').map((l) => l.lines)).toEqual([['A', 'b'], ['C']]);
  });
  it('nomi di colonna mai vuoti né ripetuti', () => {
    expect(headerNames(['nome', '', 'Nome'], 'col')).toEqual(['nome', 'col 2', 'Nome (2)']);
  });
  it('CSV con modello: segnaposto, righe vuote saltate, colonne ignote visibili', () => {
    const rows = [['Ada', '', 'X1'], ['', '', '']];
    expect(labelsFromRows(['Nome', 'Via', 'sku'], rows, '{{ nome }}\n{{via}}\n{{cap}}', 'sku')).toEqual([
      { lines: ['Ada', '{{cap}}'], code: 'X1' },
      { lines: ['{{cap}}'], code: '' },
    ]);
    expect(labelsFromRows(['a', 'b'], [['1', '2'], ['', '']], '', 'zz')).toEqual([{ lines: ['1', '2'], code: '' }]);
  });
  it('salta le etichette usate e passa al foglio dopo', () => {
    const labels = parseList('a\nb\nc', 'lines');
    const r = placeLabels(labels, TEMPLATES['a4-24'], 22, 1);
    expect(r.sheets).toBe(2);
    expect(r.placed.map((p) => [p.sheet, p.col, p.row])).toEqual([[0, 1, 7], [0, 2, 7], [1, 0, 0]]);
  });
  it('limita copie, salto e numero totale', () => {
    const one = parseList('a', 'lines');
    expect(placeLabels(one, TEMPLATES['a4-24'], 999, 0).placed).toEqual([{ sheet: 0, col: 2, row: 7, label: one[0] }]);
    const many = parseList('a\n'.repeat(30), 'lines');
    const r = placeLabels(many, TEMPLATES['a4-24'], 0, 100);
    expect(r.placed.length).toBe(MAX_LABELS);
    expect(r.tooMany).toBe(true);
    expect(placeLabels([], TEMPLATES['a4-24'], 0, 1).sheets).toBe(0);
  });
});

describe('impaginazione', () => {
  it('riduce il corpo finché il testo sta, poi taglia', () => {
    const fits = layoutLabel({ lines: Array(8).fill('riga'), code: '' }, size, style, APPROX_METRICS, null);
    expect(fits.cut).toBe(false);
    expect(fits.lines[0].size).toBeLessThan(10);
    const cut = layoutLabel({ lines: Array(40).fill('riga'), code: '' }, size, style, APPROX_METRICS, null);
    expect(cut.cut).toBe(true);
    expect(cut.lines[0].size).toBe(5);
    expect(cut.lines.every((l) => l.y > 0 && l.y < size.h)).toBe(true);
  });
  it('spezza le parole troppo lunghe senza perdere caratteri', () => {
    const r = layoutLabel({ lines: ['x'.repeat(90)], code: '' }, size, style, APPROX_METRICS, null);
    expect(r.lines.map((l) => l.text).join('')).toBe('x'.repeat(90));
    expect(r.lines.every((l) => l.width <= 64.01)).toBe(true);
  });
  it('taglia testi enormi senza bloccarsi e segnala il taglio', () => {
    const r = layoutLabel({ lines: ['x'.repeat(200_000)], code: '' }, size, style, APPROX_METRICS, null);
    expect(r.cut).toBe(true);
  });
  it('niente codice a barre se l’etichetta è troppo bassa', () => {
    const r = layoutLabel({ lines: [], code: 'A1' }, { w: 30, h: 8 }, { ...style, code: 'code128' }, APPROX_METRICS, bars);
    expect(r.badCode).toBe(true);
    expect(r.rects).toEqual([]);
  });
  it('centra il testo', () => {
    const [l] = layoutLabel({ lines: ['abc'], code: '' }, size, { ...style, align: 'center' }, APPROX_METRICS, null).lines;
    expect(l.x + l.width / 2).toBeCloseTo(35);
  });
  it('QR a sinistra e testo a destra, contenuto vuoto o troppo lungo segnalato', () => {
    const q = { ...style, code: 'qr' as const };
    const r = layoutLabel({ lines: ['ciao'], code: 'ciao' }, size, q, APPROX_METRICS, null);
    expect(r.rects.length).toBeGreaterThan(10);
    expect(r.lines[0].x).toBeGreaterThan(Math.max(...r.rects.map((x) => x.x + x.w)));
    expect(layoutLabel({ lines: ['a'], code: '' }, size, q, APPROX_METRICS, null).badCode).toBe(true);
    expect(layoutLabel({ lines: ['a'], code: 'z'.repeat(501) }, size, q, APPROX_METRICS, null).badCode).toBe(true);
  });
  it('EAN-13: aggiunge la cifra di controllo (4006381333931) e rifiuta quella errata', () => {
    const e = { ...style, code: 'ean13' as const };
    const r = layoutLabel({ lines: ['p'], code: '400638133393' }, size, e, APPROX_METRICS, bars);
    expect(r.lines.some((l) => l.text === '4006381333931')).toBe(true);
    expect(r.rects.every((x) => x.x >= 3 && x.x + x.w <= 67 && x.y + x.h <= 34)).toBe(true);
    expect(layoutLabel({ lines: ['p'], code: '4006381333932' }, size, e, APPROX_METRICS, bars).badCode).toBe(true);
  });
});

describe('PDF', () => {
  it('una pagina per foglio, in A4, anche con caratteri fuori da WinAnsi', async () => {
    const placed = placeLabels(parseList('Ünï Ω 🎉\nb', 'lines'), TEMPLATES['a4-24'], 23, 1).placed;
    const bytes = await buildLabelPdf(placed, { sheet: TEMPLATES['a4-24'], style: { ...style, code: 'qr' }, offsetX: 0, offsetY: 0, outline: true }, null);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getWidth()).toBeCloseTo(595.28, 1);
    expect(doc.getPage(0).getHeight()).toBeCloseTo(841.89, 1);
  });
  it('le misure vere sostituiscono i caratteri non supportati', async () => {
    const m = await loadMetrics();
    expect(m.clean('aΩ')).toBe('a?');
    expect(m.width('iiii', 10, false)).toBeLessThan(m.width('MMMM', 10, false));
  });
});
