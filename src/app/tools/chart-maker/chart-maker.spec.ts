// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { ChartError, MAX_CATEGORIES, chartSvg, escapeXml, niceStep, niceTicks, readData, slices, textColorOn, type ChartOptions } from './chart-maker';

const name = (n: number) => `S${n}`;
const read = (m: string[][], lang: 'it' | 'en' = 'it') => readData(m, lang, name);
const data = read([['Mese', 'A', 'B'], ['gen', '10', '-5'], ['feb', '', '8']]);
const opts = (over: Partial<ChartOptions> = {}): ChartOptions => ({
  type: 'bar', title: 'T', yLabel: 'y', values: true, legend: true, fromZero: false, colors: [], pieSeries: 0, format: String, ...over,
});
/** L'SVG deve essere XML ben formato. */
const parse = (svg: string) => {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  expect(svg).not.toMatch(/NaN|Infinity/);
  return doc;
};

describe('lettura dei dati', () => {
  it('riconosce intestazione, categorie, buchi e decimali', () => {
    expect(data.categories).toEqual(['gen', 'feb']);
    expect(data.series).toEqual([{ name: 'A', values: [10, null] }, { name: 'B', values: [-5, 8] }]);
    expect(read([['x', '1.234,5']]).series[0]).toEqual({ name: 'S1', values: [1234.5] });
    expect(read([['3'], ['4']])).toEqual({ categories: ['1', '2'], series: [{ name: 'S1', values: [3, 4] }] });
  });
  it('riconosce un\'intestazione di anni', () => {
    expect(read([['Regione', '2024', '2025'], ['Nord', '1', '2']]).series.map((s) => s.name)).toEqual(['2024', '2025']);
    expect(read([['gen', '2000', '1500']]).categories).toEqual(['gen']);
  });
  it('segnala gli errori', () => {
    expect(() => read([])).toThrow('empty');
    expect(() => read([['a', 'b']])).toThrow('empty');
    expect(() => read([['a', '1'], ['b', 'x']])).toThrow('number');
    expect(() => read(Array.from({ length: MAX_CATEGORIES + 1 }, (_, i) => [String(i), '1']))).toThrow('categories');
    expect(() => read([Array<string>(10).fill('1')])).toThrow('series');
  });
});

describe('scale', () => {
  it('sceglie passi e tacche «belle»', () => {
    expect(niceStep(0.3)).toBe(0.5);
    expect(niceStep(23)).toBe(25);
    expect(niceTicks(0, 100)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceTicks(-7, 13)).toEqual([-10, -5, 0, 5, 10, 15]);
    expect(niceTicks(0, 0.3)).toEqual([0, 0.1, 0.2, 0.3]);
  });
  it('allarga un intervallo nullo', () => {
    expect(niceTicks(5, 5)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(niceTicks(0, 0)[0]).toBe(0);
    expect(niceTicks(-5, -5).at(-1)).toBe(0);
  });
});

describe('torta', () => {
  it('calcola le quote saltando gli zeri', () => {
    const d = read([['a', '1'], ['b', '0'], ['c', '3']]);
    expect(slices(d, 0).map((s) => [s.label, s.share])).toEqual([['a', 0.25], ['c', 0.75]]);
  });
  it('rifiuta negativi e somma nulla', () => {
    expect(() => slices(data, 1)).toThrow(ChartError);
    expect(() => slices(read([['a', '0']]), 0)).toThrow('zero');
  });
  it('disegna anche una sola fetta', () => {
    const svg = chartSvg(read([['a', '5']]), opts({ type: 'donut' }));
    parse(svg);
    expect(svg).toContain('100%');
  });
});

describe('SVG', () => {
  it('è valido per ogni tipo, con negativi e buchi', () => {
    for (const type of ['bar', 'stacked', 'line', 'area'] as const) parse(chartSvg(data, opts({ type })));
    parse(chartSvg(read([['a', '2'], ['b', '3']]), opts({ type: 'pie' })));
  });
  it('disegna una barra per valore presente', () => {
    // fondo + 2 riquadri di legenda + 3 barre
    expect(parse(chartSvg(data, opts())).getElementsByTagName('rect')).toHaveLength(6);
  });
  it('neutralizza il markup e i colori non validi', () => {
    const svg = chartSvg(data, opts({ title: '<script>&"\u0001', colors: ['red" onload="x'] }));
    parse(svg);
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('onload');
    expect(escapeXml('a\u0000\ud800<')).toBe('a&#60;');
  });
  it('sceglie il testo leggibile', () => {
    expect(textColorOn('#f0e442')).toBe('#000000');
    expect(textColorOn('#0072b2')).toBe('#ffffff');
  });
});
