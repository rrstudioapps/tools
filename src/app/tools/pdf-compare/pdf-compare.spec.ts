// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { alignPages, buildReport, commonScale, diffPixels, formatPercent, pairStatus, similarity, textDiff, type Pair } from './pdf-compare';

const p = (s: string) => [s];
const intro = p('introduzione al contratto di locazione');
const terms = p('il canone mensile è di euro 500');
const end = p('firme delle parti e data');
const fmt = (pairs: Pair[]) => pairs.map((x) => `${x.a}:${x.b}`);

describe('abbinamento delle pagine', () => {
  it('una pagina inserita non sposta le successive', () => {
    expect(fmt(alignPages([intro, terms, end], [intro, p('allegato del tutto nuovo'), terms, end], 'auto'))).toEqual(['0:0', 'null:1', '1:2', '2:3']);
  });
  it('una pagina tolta', () => {
    expect(fmt(alignPages([intro, terms, end], [intro, end], 'auto'))).toEqual(['0:0', '1:null', '2:1']);
  });
  it('una pagina riscritta sul posto resta abbinata', () => {
    expect(fmt(alignPages([intro, terms, end], [intro, p('niente in comune qui'), end], 'auto'))).toEqual(['0:0', '1:1', '2:2']);
  });
  it('per numero, con documenti di lunghezza diversa', () => {
    expect(fmt(alignPages([intro], [terms, end], 'number'))).toEqual(['0:0', 'null:1']);
  });
  it('scansioni senza testo: in ordine; documenti vuoti: niente', () => {
    expect(fmt(alignPages([[], []], [[], [], []], 'auto'))).toEqual(['0:0', '1:1', 'null:2']);
    expect(alignPages([], [], 'auto')).toEqual([]);
  });
  it('somiglianza', () => {
    expect(similarity(terms, terms)).toBe(1);
    expect(similarity(p('a b'), p('c d'))).toBe(0);
    expect(similarity([], p('a'))).toBe(0);
  });
});

describe('testo e stato', () => {
  it('spazi ignorati sempre, maiuscole a richiesta', () => {
    expect(textDiff(p('a   b'), p('a b'), false).stats.identical).toBe(true);
    expect(textDiff(p('Casa'), p('casa'), false).stats.identical).toBe(false);
    expect(textDiff(p('Casa'), p('casa'), true).stats.identical).toBe(true);
  });
  it('stato della coppia', () => {
    expect(pairStatus({ a: null, b: 0 }, false, undefined)).toBe('added');
    expect(pairStatus({ a: 0, b: null }, false, undefined)).toBe('removed');
    expect(pairStatus({ a: 0, b: 0 }, false, false)).toBe('text');
    expect(pairStatus({ a: 0, b: 0 }, true, undefined)).toBe('pending');
    expect(pairStatus({ a: 0, b: 0 }, true, true)).toBe('visual');
    expect(pairStatus({ a: 0, b: 0 }, true, false)).toBe('same');
  });
  it('rapporto: solo le pagine non uguali, in formato diff', () => {
    const report = buildReport([{ a: 0, b: 0 }, { a: 1, b: 1 }], [intro, terms], [intro, p('il canone mensile è di euro 600')], ['same', 'text'], false, (x) => `pagina ${x.a}`, 'niente');
    expect(report).toBe('== pagina 1\n--- a/2\n+++ b/2\n@@ -1 +1 @@\n-il canone mensile è di euro 500\n+il canone mensile è di euro 600\n');
    expect(buildReport([{ a: 0, b: 0 }], [intro], [intro], ['same'], false, () => '', 'niente')).toBe('niente\n');
  });
});

describe('pixel', () => {
  const img = (...px: number[]) => new Uint8ClampedArray(px.flatMap((v) => [v, v, v, 255]));
  it('conta oltre la soglia ed evidenzia in rosso', () => {
    const out = new Uint8ClampedArray(12);
    expect(diffPixels(img(0, 100, 255), img(0, 120, 0), 32, out)).toBe(1);
    expect(Array.from(out.slice(8, 12))).toEqual([214, 0, 60, 255]);
    expect(out[0]).toBe(170);
    expect(diffPixels(img(0, 100), img(0, 120), 8)).toBe(1);
  });
  it('dimensioni diverse: errore', () => {
    expect(() => diffPixels(img(0), img(0, 0), 8)).toThrow(RangeError);
  });
  it('scala comune e percentuale', () => {
    expect(commonScale([{ width: 595, height: 842 }, { width: 842, height: 1191 }], 1191)).toBe(1);
    expect(commonScale([{ width: 100, height: 100 }], 1400)).toBe(2);
    expect(commonScale([], 500)).toBe(2);
    expect(formatPercent(0, 100, 'it-IT')).toBe('0%');
    expect(formatPercent(1, 1_000_000, 'it-IT')).toBe('< 0,01%');
    expect(formatPercent(1, 8, 'en-GB')).toBe('12.5%');
  });
});
