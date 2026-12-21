// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { Measure, TextItem, countAreas, countMeasure, rectFromDrag, textHits } from './pdf-redact';

const near = (r: { x: number; y: number; w: number; h: number } | null, e: [number, number, number, number]): void => {
  expect(r).not.toBeNull();
  [r!.x, r!.y, r!.w, r!.h].forEach((v, k) => expect(v).toBeCloseTo(e[k], 9));
};

describe('rectFromDrag', () => {
  it('qualunque verso di trascinamento dà lo stesso rettangolo, nei limiti della pagina', () => {
    near(rectFromDrag(0.2, 0.3, 0.6, 0.5), [0.2, 0.3, 0.4, 0.2]);
    near(rectFromDrag(0.6, 0.5, 0.2, 0.3), [0.2, 0.3, 0.4, 0.2]);
    near(rectFromDrag(-0.5, 0.1, 2, 0.2), [0, 0.1, 1, 0.1]);
  });
  it('un clic senza trascinare non crea nulla', () => {
    expect(rectFromDrag(0.5, 0.5, 0.5, 0.5)).toBeNull();
    expect(rectFromDrag(0.5, 0.5, 0.501, 0.9)).toBeNull();
  });
});

describe('textHits', () => {
  const item = { str: 'Codice fiscale RSSMRA80A01H501U del cliente', transform: [10, 0, 0, 10, 50, 700], width: 420, height: 10 };
  it('trova ogni occorrenza senza badare alle maiuscole', () => {
    const hits = textHits([item, { ...item, transform: [10, 0, 0, 10, 50, 500] }], 'rssmra80a01h501u', 600, 800);
    expect(hits).toHaveLength(2);
    // dentro la pagina, a destra dell'inizio dell'elemento e più in alto del secondo
    expect(hits[0].x).toBeGreaterThan(50 / 600);
    expect(hits[0].y).toBeLessThan(hits[1].y);
  });
  it('più occorrenze nello stesso elemento e query vuota', () => {
    expect(textHits([{ ...item, str: 'ab ab ab', width: 80 }], 'ab', 600, 800)).toHaveLength(3);
    expect(textHits([item], '   ', 600, 800)).toEqual([]);
    expect(textHits([item], 'assente', 600, 800)).toEqual([]);
  });

  // Larghezze AFM (millesimi di em) dei font standard: il PDF disegna i glifi con queste, la misura del browser le approssima.
  const AFM: Record<string, Record<string, number>> = {
    helvetica: { ...Object.fromEntries('0123456789'.split('').map((d) => [d, 556])), ' ': 278, '.': 278, A: 667, M: 833, W: 944, a: 556, b: 556, c: 500, e: 556, g: 556, h: 556, i: 222, l: 222, m: 833, n: 556, o: 556, r: 333, s: 500, t: 278, u: 556, x: 500 },
    times: { ...Object.fromEntries('0123456789'.split('').map((d) => [d, 500])), ' ': 250, '.': 250, A: 722, M: 889, W: 944, a: 444, b: 500, c: 444, e: 444, g: 500, h: 500, i: 278, l: 278, m: 778, n: 500, o: 500, r: 333, s: 389, t: 278, u: 500, x: 500 },
  };
  const afmWidth = (font: string, text: string): number => [...text].reduce((w, ch) => w + (AFM[font][ch] ?? 500), 0);
  const afmMeasure: Measure = (text, it) => afmWidth(it.fontFamily ?? 'helvetica', text);
  /** Elemento come lo dà pdf.js: `width` è la larghezza vera nel font del PDF. */
  const el = (str: string, x: number, y: number, size: number, font = 'helvetica'): TextItem => ({ str, transform: [size, 0, 0, size, x, y], width: (afmWidth(font, str) * size) / 1000, height: size, fontFamily: font });
  const W = 600;
  const H = 800;
  /** I glifi da `from` per `len` caratteri dell'elemento devono stare dentro almeno un rettangolo (in punti). */
  const covered = (hits: readonly { x: number; y: number; w: number; h: number }[], it: TextItem, from: number, len: number): boolean => {
    const font = it.fontFamily ?? 'helvetica';
    const size = it.height;
    const k = size / 1000;
    const left = it.transform[4] + afmWidth(font, it.str.slice(0, from)) * k;
    const right = left + afmWidth(font, it.str.slice(from, from + len)) * k;
    const top = it.transform[5] + 0.72 * size; // altezza delle maiuscole e delle cifre
    const bottom = it.transform[5] - 0.21 * size; // discendenti
    return hits.some((r) => r.x * W <= left + 1e-6 && (r.x + r.w) * W >= right - 1e-6 && (1 - r.y - r.h) * H <= bottom + 1e-6 && (1 - r.y) * H >= top - 1e-6);
  };
  const find = (it: TextItem, q: string): number => it.str.toLowerCase().indexOf(q.toLowerCase());

  it('copre tutta la parola cercata anche con caratteri di larghezze diverse (caso segnalato: «12345678»)', () => {
    const line = el('Account number 12345678 belongs to Alex Morgan.', 72, 700, 16);
    const hits = textHits([line], '12345678', W, H, afmMeasure);
    expect(hits).toHaveLength(1);
    expect(covered(hits, line, find(line, '12345678'), 8)).toBe(true);
  });
  it('lettere larghe e strette, serif e all\'inizio o alla fine dell\'elemento', () => {
    for (const font of ['helvetica', 'times']) {
      for (const [str, q] of [
        ['iiii WWW iiii', 'WWW'],
        ['WWWW iiii WWWW', 'iiii'],
        ['Mxm number lllll', 'Mxm'],
        ['total 9876 WWWWW', 'WWWWW'],
      ]) {
        const it = el(str, 50, 400, 12, font);
        expect(covered(textHits([it], q, W, H, afmMeasure), it, find(it, q), q.length), `${font} «${q}» in «${str}»`).toBe(true);
      }
    }
  });
  it('con la misura il rettangolo segue i glifi, il conteggio dei caratteri lascia scoperte le cifre dopo le «i»', () => {
    const it = el('iiiiiiiiiiiiiiiiiiii 12345678', 50, 400, 16);
    expect(covered(textHits([it], '12345678', W, H, afmMeasure), it, find(it, '12345678'), 8)).toBe(true);
    expect(covered(textHits([it], '12345678', W, H, countMeasure), it, find(it, '12345678'), 8)).toBe(false);
  });
  it('monospazio: il conteggio dei caratteri è esatto', () => {
    const mono: Measure = (t) => t.length;
    const it = { str: 'id: 00042 and 00042', transform: [10, 0, 0, 10, 40, 300], width: 19 * 6, height: 10 };
    const hits = textHits([it], '00042', W, H, mono);
    expect(hits).toHaveLength(2);
    for (const [k, from] of [[0, 4], [1, 14]]) {
      expect(hits[k].x * W).toBeLessThanOrEqual(40 + from * 6);
      expect((hits[k].x + hits[k].w) * W).toBeGreaterThanOrEqual(40 + (from + 5) * 6);
    }
  });
  it('occorrenze ripetute nella stessa riga: un rettangolo per ciascuna, tutte coperte', () => {
    const it = el('ABC-123 then WWW ABC-123 and iii ABC-123', 30, 500, 11);
    const hits = textHits([it], 'abc-123', W, H, afmMeasure);
    expect(hits).toHaveLength(3);
    let from = -1;
    for (let k = 0; k < 3; k++) {
      from = it.str.indexOf('ABC-123', from + 1);
      expect(covered(hits, it, from, 7)).toBe(true);
    }
  });
  it('parola divisa fra due elementi della stessa riga (cambio di font a metà): trovata e coperta tutta', () => {
    const a = el('Number 1234', 72, 600, 14);
    const b = el('5678 ok', a.transform[4] + a.width, 600, 14, 'times');
    const hits = textHits([a, b], '12345678', W, H, afmMeasure);
    expect(hits).toHaveLength(1);
    expect(covered(hits, a, 7, 4)).toBe(true);
    expect(covered(hits, b, 0, 4)).toBe(true);
  });
  it('nome e cognome in due elementi separati da uno spazio visibile', () => {
    const a = el('Alex', 100, 650, 12);
    const b = el('Morgan.', 100 + a.width + 3.3, 650, 12);
    const hits = textHits([a, b], 'alex  morgan', W, H, afmMeasure);
    expect(hits).toHaveLength(1);
    expect(covered(hits, a, 0, 4)).toBe(true);
    expect(covered(hits, b, 0, 6)).toBe(true);
    // senza spazio nella query non si trova (gli elementi distanti non si fondono in una parola)
    expect(textHits([a, b], 'alexmorgan', W, H, afmMeasure)).toEqual([]);
  });
  it('righe diverse non si uniscono', () => {
    const a = el('1234', 72, 600, 12);
    const b = el('5678', 72 + a.width, 580, 12);
    expect(textHits([a, b], '12345678', W, H, afmMeasure)).toEqual([]);
    // la riga dopo, sotto, anche se inizia a destra della fine della prima
    expect(textHits([a, { ...b, transform: [12, 0, 0, 12, 72 + a.width, 586] }], '12345678', W, H, afmMeasure)).toEqual([]);
  });
  it('elemento vuoto «a capo» fra due pezzi della stessa riga (pdf.js, cambio di font): la riga resta unita', () => {
    const a = el('Signed by Alex', 45, 782, 16);
    const gap = { str: '', transform: [16, 0, 0, 16, a.transform[4] + a.width + 5, 782], width: 0, height: 0 };
    const b = el('Morgan', a.transform[4] + a.width + 5, 782, 16);
    const hits = textHits([a, gap, b], 'Alex Morgan', W, H, afmMeasure);
    expect(hits).toHaveLength(1);
    expect(covered(hits, a, 10, 4)).toBe(true);
    expect(covered(hits, b, 0, 6)).toBe(true);
  });
});

describe('countAreas', () => {
  it('conta aree e pagine toccate', () => {
    expect(countAreas({ 0: [{ x: 0, y: 0, w: 1, h: 1 }], 2: [], 3: [{ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 }] })).toEqual({ areas: 3, pages: 2 });
  });
});
