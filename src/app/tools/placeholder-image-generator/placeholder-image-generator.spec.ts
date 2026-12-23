// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import {
  MAX_AREA, MAX_BATCH, bestTextColor, buildSvg, checkBatch, contrastLevel, contrastRatio, defaultText, escapeXml, fileName,
  fontSizeFor, formatRatio, htmlSnippet, labelFor, normalizeHex, parseSize, parseSizeList, svgDataUri, uniqueNames,
} from './placeholder-image-generator';

describe('parseSize', () => {
  it('legge i separatori comuni', () => {
    for (const t of ['800x600', '800 × 600', '800X600', '800*600', '800,600', '800 600', ' 800x600 ']) {
      expect(parseSize(t)).toEqual({ ok: true, size: { w: 800, h: 600 } });
    }
  });
  it('un solo numero è un quadrato', () => {
    expect(parseSize('300')).toEqual({ ok: true, size: { w: 300, h: 300 } });
  });
  it('rifiuta testo, negativi e decimali', () => {
    for (const t of ['', 'abc', '-5x5', '10.5x20', '10x', 'x10', '1x2x3']) {
      expect(parseSize(t)).toEqual({ ok: false, error: 'format' });
    }
  });
  it('rispetta i limiti di lato e area', () => {
    expect(parseSize('0x10')).toEqual({ ok: false, error: 'range' });
    expect(parseSize('8001x10')).toEqual({ ok: false, error: 'range' });
    expect(parseSize('8000x2000')).toEqual({ ok: true, size: { w: 8000, h: 2000 } });
    expect(parseSize('8000x2001')).toEqual({ ok: false, error: 'area' });
    expect(MAX_AREA).toBe(16_000_000);
  });
});

describe('parseSizeList', () => {
  it('una per riga o separate da punto e virgola, righe vuote ignorate', () => {
    const l = parseSizeList('100x100\n\n200x50; 300\nxx');
    expect(l.map((x) => x.line)).toEqual([1, 3, 3, 4]);
    expect(l.filter((x) => x.result.ok)).toHaveLength(3);
    expect(l[3].result).toEqual({ ok: false, error: 'format' });
  });
});

describe('checkBatch', () => {
  it('controlla vuoto, quantità e area', () => {
    expect(checkBatch([])).toBe('empty');
    expect(checkBatch(Array.from({ length: MAX_BATCH + 1 }, () => ({ w: 1, h: 1 })))).toBe('tooMany');
    expect(checkBatch([{ w: 4000, h: 4000 }, { w: 4000, h: 4000 }, { w: 4000, h: 4000 }, { w: 4000, h: 4000 }])).toBe('tooBig');
    expect(checkBatch([{ w: 10, h: 10 }])).toBeNull();
  });
});

describe('colori e contrasto', () => {
  it('normalizza gli esadecimali', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('ff8800')).toBe('#ff8800');
    expect(normalizeHex('#ggg')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
  });
  it('contrasto noto', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#fff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
    expect(contrastRatio('zz', '#fff')).toBeNull();
  });
  it('livelli', () => {
    expect(contrastLevel(21)).toBe('aaa');
    expect(contrastLevel(4.5)).toBe('aa');
    expect(contrastLevel(3.2)).toBe('large');
    expect(contrastLevel(1.5)).toBe('fail');
  });
  it('testo migliore sullo sfondo', () => {
    expect(bestTextColor('#000000')).toBe('#ffffff');
    expect(bestTextColor('#ffffff')).toBe('#000000');
    expect(bestTextColor('#cccccc')).toBe('#000000');
  });
});

describe('testo e SVG', () => {
  it('testo predefinito e ripulito', () => {
    expect(defaultText(800, 600)).toBe('800×600');
    expect(labelFor('  ', 10, 20)).toBe('10×20');
    expect(labelFor('a\n\tb', 1, 1)).toBe('a b');
    expect(labelFor('x'.repeat(200), 1, 1)).toHaveLength(80);
  });
  it('corpo del testo entro i limiti', () => {
    expect(fontSizeFor(10, 10, 'ABCDEFGH')).toBeGreaterThanOrEqual(6);
    expect(fontSizeFor(1000, 100, '1000×100')).toBeLessThanOrEqual(22);
    expect(fontSizeFor(1000, 1000, 'A')).toBe(220);
  });
  it('SVG con dimensioni, colori e testo escapato', () => {
    const svg = buildSvg(300, 200, '#112233', '#ffffff', '<b>&"\'');
    expect(svg).toContain('width="300" height="200" viewBox="0 0 300 200"');
    expect(svg).toContain('fill="#112233"');
    expect(svg).toContain('&lt;b&gt;&amp;&quot;&apos;');
    expect(svg).not.toContain('<b>');
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
  });
  it('data URI e snippet', () => {
    expect(svgDataUri('<svg/>')).toBe('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E');
    expect(htmlSnippet('data:x', 10, 20, 'a"b')).toBe('<img src="data:x" width="10" height="20" alt="a&quot;b">');
    expect(escapeXml('<&>')).toBe('&lt;&amp;&gt;');
  });
  it('nomi di file', () => {
    expect(fileName(800, 600, 'jpg')).toBe('placeholder-800x600.jpg');
    expect(uniqueNames(['a.png', 'a.png', 'b.png', 'a.png'])).toEqual(['a.png', 'a-2.png', 'b.png', 'a-3.png']);
  });
});

describe('difetti corretti', () => {
  it('un’emoji sul limite non viene spezzata e il data URI non lancia', () => {
    const text = 'x'.repeat(79) + '\u{1F600}';
    expect(labelFor(text, 1, 1)).toBe(text);
    expect(() => svgDataUri(buildSvg(10, 10, '#000000', '#ffffff', text))).not.toThrow();
    expect(() => svgDataUri(buildSvg(10, 10, '#000000', '#ffffff', 'a\ud800b\uffff'))).not.toThrow();
    expect(labelFor('a\ud800b', 1, 1)).toBe('a b');
  });
  it('il rapporto di contrasto non si arrotonda per eccesso', () => {
    expect(formatRatio(4.4978, 'it')).toBe('4,49');
    expect(formatRatio(contrastRatio('#777777', '#ffffff')!, 'en')).toBe('4.47');
    expect(formatRatio(21, 'en')).toBe('21.00');
  });
});
