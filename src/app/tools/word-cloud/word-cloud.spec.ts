// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_WORDS, SHAPES, countWords, layoutCloud, toSvg, type LayoutOptions, type Measure } from './word-cloud';

const measure: Measure = (word, size) => word.length * size * 0.6;
const layout: LayoutOptions = { shape: 'landscape', palette: 'ocean', rotation: 'some', seed: 3 };
const count = (text: string, stop: 'auto' | 'it' | 'en' | 'none' = 'auto', exclude = '') =>
  countWords(text, { stop, exclude, maxWords: 100 });

describe('word-cloud: conteggio', () => {
  it('toglie le parole vuote italiane e le elisioni', () => {
    const r = count("Il gatto e il cane: l'albero del gatto è alto. L’albero!");
    expect(r.lang).toBe('it');
    expect(r.items.slice(0, 2)).toEqual([{ word: 'albero', count: 2 }, { word: 'gatto', count: 2 }]);
    expect(r.items.map((i) => i.word)).not.toContain('il');
  });

  it('toglie le parole vuote inglesi e il possessivo', () => {
    const r = count("The dog and the dog's bone are in the garden. It's the dog.");
    expect(r.lang).toBe('en');
    expect(r.items[0]).toEqual({ word: 'dog', count: 3 });
    expect(r.items.map((i) => i.word)).not.toContain('the');
    expect(r.items.map((i) => i.word)).not.toContain('it');
  });

  it('con «none» tiene le parole vuote ma non i numeri né le lettere singole', () => {
    expect(count('il 2026 e il 42', 'none').items).toEqual([{ word: 'il', count: 2 }]);
  });

  it('rispetta le esclusioni e il numero massimo', () => {
    expect(count('mela pera mela uva', 'none', 'Mela, uva').items).toEqual([{ word: 'pera', count: 1 }]);
    const many = Array.from({ length: 300 }, (_, i) => `parola${i}`).join(' ');
    const r = countWords(many, { stop: 'none', exclude: '', maxWords: 1000 });
    expect(r.items).toHaveLength(MAX_WORDS);
    expect(r.distinct).toBe(300);
  });

  it('testo vuoto: nessuna parola', () => {
    expect(count('  ').items).toEqual([]);
  });
});

describe('word-cloud: disposizione', () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ word: `parola${i}`, count: 60 - i }));

  it('è ripetibile dal seme e cambia con il seme', () => {
    const a = layoutCloud(items, layout, measure);
    expect(layoutCloud(items, layout, measure)).toEqual(a);
    expect(layoutCloud(items, { ...layout, seed: 4 }, measure)).not.toEqual(a);
  });

  it('non sovrappone le parole e resta nel disegno', () => {
    for (const shape of ['landscape', 'square', 'portrait'] as const) {
      const c = layoutCloud(items, { ...layout, shape, rotation: 'many' }, measure);
      expect(c.words.length + c.skipped).toBe(items.length);
      expect(c.words.length).toBeGreaterThan(40);
      const boxes = c.words.map((w) => {
        const len = measure(w.word, w.size);
        const [bw, bh] = w.rotate ? [w.size, len] : [len, w.size];
        return { l: w.x - bw / 2, r: w.x + bw / 2, t: w.y - bh / 2, b: w.y + bh / 2 };
      });
      boxes.forEach((a, i) => {
        expect(a.l).toBeGreaterThanOrEqual(0);
        expect(a.r).toBeLessThanOrEqual(SHAPES[shape].width);
        expect(a.t).toBeGreaterThanOrEqual(0);
        expect(a.b).toBeLessThanOrEqual(SHAPES[shape].height);
        for (const b of boxes.slice(i + 1)) expect(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t).toBe(false);
      });
    }
  });

  it('dà corpo maggiore alle parole più frequenti e rimpicciolisce quelle lunghissime', () => {
    const c = layoutCloud([{ word: 'a'.repeat(80), count: 9 }, { word: 'bb', count: 1 }], { ...layout, rotation: 'none' }, measure);
    expect(c.words).toHaveLength(2);
    expect(measure(c.words[0].word, c.words[0].size)).toBeLessThanOrEqual(SHAPES.landscape.width);
    const d = layoutCloud(items, layout, measure);
    expect(d.words[0].size).toBeGreaterThan(d.words[d.words.length - 1].size);
  });

  it('senza parole dà un disegno vuoto', () => {
    expect(layoutCloud([], layout, measure)).toMatchObject({ words: [], skipped: 0 });
  });
});

describe('word-cloud: SVG', () => {
  const cloud = { width: 10, height: 10, skipped: 0, words: [{ word: '<a&"b>', count: 1, x: 5, y: 5, size: 10, rotate: -90 as const, color: '#000000' }] };

  it('protegge il testo e gli attributi', () => {
    const svg = toSvg(cloud, 'ink', 'serif', false);
    expect(svg).toContain('&lt;a&amp;&quot;b&gt;');
    expect(svg).toContain('font-family="Georgia, &quot;Times New Roman&quot;, serif"');
    expect(svg).toContain('rotate(-90)');
    expect(svg).toContain('<rect');
  });

  it('con lo sfondo trasparente non ha il rettangolo', () => {
    expect(toSvg(cloud, 'ink', 'sans', true)).not.toContain('<rect');
  });
});
