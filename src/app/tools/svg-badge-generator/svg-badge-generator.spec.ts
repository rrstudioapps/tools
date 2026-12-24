// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import {
  MAX_TEXT, badgeFileName, buildBadge, cleanText, contrast, escapeXml, fallbackMeasure, htmlSnippet, isSafeUrl,
  markdownSnippet, parseColor, parseIconPath, textColor, type BadgeInput,
} from './svg-badge-generator';

const base: BadgeInput = { label: 'build', value: 'passing', labelBg: '#555', valueBg: '#1f6f43', style: 'flat', icon: '', iconBox: '24' };
const ten = () => 10;

function ok(input: Partial<BadgeInput> = {}, measure = ten) {
  const r = buildBadge({ ...base, ...input }, measure);
  if (!r.ok) throw new Error(r.errors.join());
  return r.badge;
}
const errors = (input: Partial<BadgeInput>) => {
  const r = buildBadge({ ...base, ...input });
  return r.ok ? [] : r.errors;
};
const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');

describe('colori', () => {
  it('normalizza le forme ammesse', () => {
    expect(parseColor('#ABC')).toBe('#aabbcc');
    expect(parseColor(' 1F6F43 ')).toBe('#1f6f43');
    expect(parseColor('red')).toBeNull();
    expect(parseColor('#12345')).toBeNull();
  });

  it('calcola il contrasto con i valori di WCAG', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  it('sceglie bianco o nero e supera sempre 4,5:1', () => {
    expect(textColor('#000080').color).toBe('#ffffff');
    expect(textColor('#ffff00').color).toBe('#000000');
    for (let v = 0; v < 256; v++) expect(textColor('#' + v.toString(16).padStart(2, '0').repeat(3)).ratio).toBeGreaterThan(4.5);
  });
});

describe('buildBadge', () => {
  it('somma margini e testi', () => {
    const b = ok();
    expect([b.width, b.height, b.alt]).toEqual([44, 20, 'build: passing']);
    expect(b.svg).toContain('textLength="10"');
  });

  it('usa maiuscole, grassetto e altezza 28 nello stile grande', () => {
    const b = ok({ style: 'large' });
    expect(b.height).toBe(28);
    expect(b.svg).toContain('>BUILD</text>');
    expect(b.svg).toContain('font-weight="bold"');
    expect(b.alt).toBe('build: passing');
  });

  it('ritaglia gli angoli nello stile arrotondato', () => {
    expect(ok({ style: 'rounded' }).svg).toContain('rx="10"');
    expect(ok().svg).not.toContain('clipPath');
  });

  it('con etichetta vuota resta solo il valore', () => {
    const b = ok({ label: '  ' });
    expect(b.width).toBe(22);
    expect(b.labelText).toBeNull();
    expect(b.alt).toBe('passing');
  });

  it('aggiunge lo spazio per l’icona', () => {
    expect(ok({ icon: 'M0 0h24v24H0z' }).width).toBe(44 + 14 + 4);
    expect(ok({ label: '', icon: 'M0 0h24' }).width).toBe(22 + 26);
  });

  it('produce XML valido anche con caratteri speciali e di controllo', () => {
    const b = ok({ label: '<a & "b">', value: "x'\u0000y\nz\ud800" });
    const doc = parse(b.svg);
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(doc.documentElement.getAttribute('aria-label')).toBe('<a & "b">: x\'y z');
    expect(doc.getElementsByTagName('script')).toHaveLength(0);
  });

  it('segnala gli errori', () => {
    expect(errors({ value: '' })).toEqual(['value']);
    expect(errors({ value: 'x'.repeat(MAX_TEXT + 1) })).toEqual(['long']);
    expect(errors({ labelBg: 'blu', valueBg: '' })).toEqual(['labelBg', 'valueBg']);
    expect(errors({ icon: '<script>' })).toEqual(['icon']);
    expect(errors({ icon: 'M0 0', iconBox: '0' })).toEqual(['iconBox']);
  });
});

describe('icona, misure e frammenti', () => {
  it('accetta un path o un solo attributo d', () => {
    expect(parseIconPath('')).toBe('');
    expect(parseIconPath('m1,2 3 4z')).toBe('m1,2 3 4z');
    expect(parseIconPath('<path id="x" d="M1 1\n h2"/>')).toBe('M1 1 h2');
    expect(parseIconPath('<path d="M1 1"/><path d="M2 2"/>')).toBeNull();
    expect(parseIconPath('M0 0" onload="x')).toBeNull();
    expect(parseIconPath('L1 1')).toBeNull();
  });

  it('stima larghezze diverse per lettere strette e larghe', () => {
    expect(fallbackMeasure('iii', 11, false)).toBeLessThan(fallbackMeasure('mmm', 11, false));
    expect(fallbackMeasure('abc', 11, true)).toBeGreaterThan(fallbackMeasure('abc', 11, false));
  });

  it('crea Markdown e HTML con testo alternativo', () => {
    expect(markdownSnippet('a: [b]', 'my badge (1).svg', '')).toBe('![a: \\[b\\]](my%20badge%20%281%29.svg)');
    expect(markdownSnippet('a', 'b.svg', 'https://example.com/')).toBe('[![a](b.svg)](https://example.com/)');
    expect(htmlSnippet({ alt: 'a "b"', width: 10, height: 20 }, 'b.svg', 'https://example.com/?a=1&b=2')).toBe(
      '<a href="https://example.com/?a=1&amp;b=2"><img src="b.svg" alt="a &quot;b&quot;" width="10" height="20"></a>',
    );
  });

  it('rifiuta gli schemi pericolosi', () => {
    expect(isSafeUrl('https://example.org/x')).toBe(true);
    expect(isSafeUrl('img/badge.svg')).toBe(true);
    expect(isSafeUrl(' JavaScript:alert(1)')).toBe(false);
    expect(isSafeUrl('data:text/html,x')).toBe(false);
  });

  it('pulisce testi e nomi di file', () => {
    expect(cleanText('a\r\nb\u0007')).toBe('a b');
    expect(escapeXml('<&>')).toBe('&lt;&amp;&gt;');
    expect(badgeFileName('Versione', 'è 1.2')).toBe('badge-versione-e-1-2.svg');
    expect(badgeFileName('', '★')).toBe('badge.svg');
  });
});
