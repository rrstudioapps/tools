// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { DEFAULT_OPTIONS, cleanUrl, escapeText, htmlToMarkdown, pickPaste, type MarkdownOptions } from './html-to-markdown';

const md = (html: string, o: Partial<MarkdownOptions> = {}) => htmlToMarkdown(html, { ...DEFAULT_OPTIONS, ...o }).markdown.replace(/\n$/, '');

describe('html-to-markdown: blocchi', () => {
  it('titoli ATX e setext', () => {
    expect(md('<h1>Titolo</h1><h3><b>Sotto</b></h3>')).toBe('# Titolo\n\n### Sotto');
    expect(md('<h1>Uno</h1><h2>Due</h2><h3>Tre</h3>', { headings: 'setext' })).toBe('Uno\n===\n\nDue\n---\n\n### Tre');
  });

  it('paragrafi, a capo forzati e spazi', () => {
    expect(md('<p>  uno\n   due&nbsp;tre </p><p>a<br>b<br></p><hr>')).toBe('uno due tre\n\na\\\nb\n\n---');
  });

  it('elenchi annidati, numerazione e scelta del simbolo', () => {
    const html = '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol start="3"><li>d<ol><li>e</li></ol></li></ol>';
    expect(md(html)).toBe('- a\n  - b\n- c\n\n3. d\n   1. e');
    expect(md('<ul><li>x</li></ul>', { bullet: '*' })).toBe('* x');
  });

  it('elenchi di attività GFM', () => {
    expect(md('<ul><li><input type="checkbox" checked> fatto</li><li><input type="checkbox"> no</li></ul>')).toBe('- [x] fatto\n- [ ] no');
  });

  it('citazioni con più blocchi', () => {
    expect(md('<blockquote><p>a</p><blockquote>b</blockquote></blockquote>')).toBe('> a\n>\n> > b');
  });

  it('blocchi di codice con linguaggio e recinto più lungo del contenuto', () => {
    expect(md('<pre><code class="language-js">let a = `x`;\n  *no*</code></pre>')).toBe('```js\nlet a = `x`;\n  *no*\n```');
    expect(md('<pre>```\ncodice\n```</pre>')).toBe('````\n```\ncodice\n```\n````');
    expect(md('<pre>a<br>b</pre>', { fence: '~~~' })).toBe('~~~\na\nb\n~~~');
  });

  it('tabelle con allineamento, barre protette e celle unite', () => {
    const html = '<table><thead><tr><th>A</th><th align="right">B</th></tr></thead><tbody><tr><td>x|y</td><td>1<br>2</td></tr><tr><td colspan="2">z</td></tr></tbody></table>';
    expect(md(html)).toBe('| A | B |\n| --- | ---: |\n| x\\|y | 1<br>2 |\n| z |  |');
    expect(md('<table><tr><td rowspan="2">r</td><td>1</td></tr><tr><td>2</td></tr></table>')).toBe('| r | 1 |\n| --- | --- |\n|  | 2 |');
  });

  it('le tabelle di impaginazione diventano paragrafi', () => {
    expect(md('<table><tr><td><p>solo</p></td></tr></table>')).toBe('solo');
  });
});

describe('html-to-markdown: in linea', () => {
  it('grassetto, corsivo, barrato e codice', () => {
    expect(md('<p><b>g</b> <i>c</i> <del>x</del> <code>a`b</code></p>')).toBe('**g** *c* ~~x~~ ``a`b``');
    expect(md('<p><b>g</b> <i>c</i></p>', { emphasis: '_' })).toBe('__g__ _c_');
    expect(md('<p>pa<i>ro</i>la</p>', { emphasis: '_' })).toBe('pa*ro*la');
  });

  it('sposta spazi e punteggiatura fuori dai delimitatori e unisce i tratti vicini', () => {
    expect(md('<p><b>uno </b><b>due </b>tre</p>')).toBe('**uno due** tre');
    expect(md('<p><b>Nota:</b>testo</p>')).toBe('**Nota**:testo');
    expect(md('<p><b>a <i>b</i></b><i> c</i></p>')).toBe('**a *b*** *c*');
    expect(md('<p><b> </b>x</p>')).toBe('x');
  });

  it('link: inline, per riferimento, autolink e indirizzi pericolosi', () => {
    expect(md('<a href="https://e.org/a (1)" title="T">qui</a>')).toBe('[qui](https://e.org/a%20%281%29 "T")');
    expect(md('<p><a href="/a">uno</a> <a href="/a">due</a></p>', { links: 'reference' })).toBe('[uno][1] [due][1]\n\n[1]: /a');
    expect(md('<a href="https://e.org/">https://e.org/</a>')).toBe('<https://e.org/>');
    expect(md('<a href="javascript:alert(1)">no</a>')).toBe('no');
  });

  it('un link che racchiude blocchi resta un link', () => {
    expect(md('<a href="/x"><div>scheda</div></a>')).toBe('[scheda](/x)');
  });

  it('immagini: tenute, ridotte al testo, tolte; quelle incorporate si contano', () => {
    const html = '<p>a <img src="f.png" alt="foto"></p>';
    expect(md(html)).toBe('a ![foto](f.png)');
    expect(md(html, { images: 'alt' })).toBe('a foto');
    expect(md(html, { images: 'remove' })).toBe('a');
    expect(htmlToMarkdown('<img src="data:image/png;base64,AAAA" alt="x">')).toEqual({ markdown: 'x\n', skippedImages: 1 });
  });

  it('protegge la sintassi Markdown presente nel testo', () => {
    expect(escapeText('*a* [b] snake_case _x_ <div> &amp; 1<2')).toBe('\\*a\\* \\[b\\] snake_case \\_x\\_ \\<div> \\&amp; 1<2');
    expect(md('<p># no</p><p>1. no</p><p>- no</p><p>&gt; no</p>')).toBe('\\# no\n\n1\\. no\n\n\\- no\n\n\\> no');
  });

  it('ignora script, stili ed elementi nascosti', () => {
    expect(md('<style>p{}</style><script>alert(1)</script><p>a<span style="display:none">b</span></p>')).toBe('a');
    expect(md('')).toBe('');
  });

  it('non esaurisce la pila con annidamenti enormi', () => {
    expect(md('<div>'.repeat(3000) + 'fondo' + '</div>'.repeat(3000))).toContain('fondo');
    expect(md('<ul>'.repeat(3000) + '<li>voce</li>' + '</ul>'.repeat(3000))).toContain('voce');
  });
});

describe('html-to-markdown: Google Docs e Word', () => {
  it('ignora il grassetto finto di Google Docs e legge lo stile', () => {
    const html = '<b style="font-weight:normal" id="docs-internal-guid-1"><p><span style="font-weight:700">G</span><span style="font-style:italic"> c</span> <span style="font-family:\'Courier New\'">k</span></p></b>';
    expect(md(html)).toBe('**G** *c* `k`');
  });

  it('elenchi annidati di Google Docs e link con reindirizzamento', () => {
    expect(md('<ul><li><p>a</p></li><ul><li><p>b</p></li></ul></ul>')).toBe('- a\n  - b');
    expect(cleanUrl('https://www.google.com/url?q=https://e.org/x&sa=D')).toBe('https://e.org/x');
  });

  it('ricostruisce gli elenchi di Word', () => {
    const p = (level: number, symbol: string, text: string) =>
      `<p class="MsoListParagraph" style="mso-list:l0 level${level} lfo1"><![if !supportLists]><span style="mso-list:Ignore">${symbol}&nbsp;&nbsp;</span><![endif]>${text}<o:p></o:p></p>`;
    expect(md(p(1, '·', 'uno') + p(2, 'o', 'due') + p(1, '·', 'tre'))).toBe('- uno\n  - due\n- tre');
    expect(md(p(1, '1.', 'a') + p(1, '2.', 'b') + '<p>fine</p>')).toBe('1. a\n2. b\n\nfine');
  });
});

describe('html-to-markdown: incolla', () => {
  it('usa l\'HTML degli appunti, salvo quando il testo è già sorgente HTML', () => {
    expect(pickPaste('<b>x</b>', 'x')).toBe('<b>x</b>');
    expect(pickPaste('<div><span>&lt;p&gt;</span></div>', '<p>ciao</p>')).toBeNull();
    expect(pickPaste('', 'solo testo')).toBeNull();
  });
});
