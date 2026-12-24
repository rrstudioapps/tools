// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_OPTIONS, MAX_DEPTH, componentName, htmlToJsx, parseMarkup, parseStyle, styleProperty, type JsxOptions } from './html-to-jsx';

const jsx = (html: string, o: Partial<JsxOptions> = {}) => htmlToJsx(html, { ...DEFAULT_OPTIONS, ...o }).code.replace(/\n$/, '');
const codes = (html: string) => htmlToJsx(html).warnings.map((w) => w.code);

describe('attributi', () => {
  it('class, for e nomi camelCase', () => {
    expect(jsx('<label class="a  b" for="x" tabindex="2">Nome</label>')).toBe('<label className="a b" htmlFor="x" tabIndex={2}>Nome</label>');
  });
  it('SVG: trattini, spazi dei nomi e maiuscole', () => {
    expect(jsx('<svg viewbox="0 0 1 1" xmlns:xlink="x"><path stroke-width="2" xlink:href="#a" d="M0 0\n  L1 1"/></svg>')).toBe(
      '<svg viewBox="0 0 1 1" xmlnsXlink="x">\n  <path strokeWidth="2" xlinkHref="#a" d="M0 0 L1 1" />\n</svg>',
    );
    expect(jsx('<svg><lineargradient id="g"/><foreignObject><DIV/></foreignObject></svg>')).toBe(
      '<svg>\n  <linearGradient id="g" />\n  <foreignObject>\n    <div />\n  </foreignObject>\n</svg>',
    );
  });
  it('data-* e aria-* restano invariati', () => {
    expect(jsx('<div data-user-id="1" ARIA-LABEL="a" data-x></div>')).toBe('<div data-user-id="1" aria-label="a" data-x="" />');
  });
  it('booleani, value e checked diventano non controllati', () => {
    expect(jsx('<input type="checkbox" checked="checked" disabled value="1">')).toBe('<input type="checkbox" defaultChecked disabled value="1" />');
    expect(jsx('<input value="ciao" readonly>')).toBe('<input defaultValue="ciao" readOnly />');
  });
  it('select e textarea usano defaultValue', () => {
    expect(jsx('<select><option value="a">A<option selected>B</select>')).toBe(
      '<select defaultValue="B">\n  <option value="a">A</option>\n  <option>B</option>\n</select>',
    );
    expect(jsx('<select multiple><option selected>a</option><option selected>b</option></select>').split('\n')[0]).toBe('<select multiple defaultValue={["a", "b"]}>');
    expect(jsx('<textarea>\nuno &amp; "due"</textarea>')).toBe('<textarea defaultValue={"uno & \\"due\\""} />');
  });
  it('valori con virgolette ed entità', () => {
    expect(jsx("<a title='dice \"sì\"' href=\"?a=1&amp;amp;b\">x</a>")).toBe('<a title={"dice \\"sì\\""} href="?a=1&amp;amp;b">x</a>');
  });
  it('eventi svuotati, codice nel commento', () => {
    const r = htmlToJsx('<button onclick="go(1) /* x */" ondblclick="">ok</button>');
    expect(r.code).toBe('<button onClick={() => { /* go(1) /* x * / */ }} onDoubleClick={() => {}}>ok</button>\n');
    expect(r.warnings).toEqual([{ code: 'events', names: 'onclick, ondblclick' }]);
  });
  it('scarta i nomi non validi in JSX e i doppioni', () => {
    const r = htmlToJsx('<div @click="a" inkscape:label="b" class="x" className="y"></div>');
    expect(r.code).toBe('<div className="x" />\n');
    expect(r.warnings.map((w) => w.code)).toEqual(['badAttr', 'duplicate']);
  });
  it('segnala gli indirizzi javascript:', () => {
    expect(codes('<a href="javascript:void(0)">x</a>')).toEqual(['jsUrl']);
  });
});

describe('style', () => {
  it('nomi delle proprietà', () => {
    expect(styleProperty('background-color')).toBe('backgroundColor');
    expect(styleProperty('-webkit-line-clamp')).toBe('WebkitLineClamp');
    expect(styleProperty('-ms-transform')).toBe('msTransform');
    expect(styleProperty('--Gap-X')).toBe('--Gap-X');
  });
  it('punti e virgola dentro url e virgolette', () => {
    expect(parseStyle('background: url("a;b.png"); content: \';\'; /* c: d; */ color:red;;bad')).toEqual([
      ['background', 'url("a;b.png")'],
      ['content', "';'"],
      ['color', 'red'],
    ]);
  });
  it('oggetto JSX, variabili e !important', () => {
    const r = htmlToJsx('<p style="--x: 1; COLOR: red !important">a</p>');
    expect(r.code).toBe('<p style={{ "--x": "1", color: "red" }}>a</p>\n');
    expect(r.warnings).toEqual([{ code: 'important', names: 'color' }]);
    expect(jsx('<p style="">a</p>')).toBe('<p>a</p>');
  });
});

describe('testo e spazi', () => {
  it('conserva gli spazi significativi tra elementi in linea', () => {
    expect(jsx('<p>Ciao <b>a</b> <i>tutti</i>!</p>')).toBe('<p>\n  Ciao{" "}\n  <b>a</b>{" "}\n  <i>tutti</i>\n  !\n</p>');
  });
  it('ignora l’indentazione tra blocchi', () => {
    expect(jsx('<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>')).toBe('<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>');
  });
  it('spazi ai bordi degli elementi in linea e vicino ai commenti', () => {
    expect(jsx('<span> <b>x</b></span>')).toBe('<span>\n  {" "}\n  <b>x</b>\n</span>');
    expect(jsx('<a>\n  <b>x</b>\n</a>')).toBe('<a>\n  <b>x</b>\n</a>');
    expect(jsx('<div>\n  <!-- c -->\n  <span>a</span>\n</div>')).toBe('<div>\n  {/* c */}\n  <span>a</span>\n</div>');
  });
  it('nomi insoliti: maiuscole, tag come «constructor», elementi personalizzati', () => {
    expect(jsx('<DIV ID="a">x</DIV>')).toBe('<div id="a">x</div>');
    expect(jsx('<constructor/>')).toBe('<constructor />');
    expect(jsx('<my-el/>', { component: true })).toContain('props: Record<string, unknown>');
  });
  it('protegge graffe, minori ed entità', () => {
    expect(jsx('<p>{x} &lt; 2</p>')).toBe('<p>{"{x} < 2"}</p>');
    expect(jsx('<p>a&nbsp;b &amp;copy; &euro;</p>')).toBe('<p>a&nbsp;b &amp;copy; €</p>');
    expect(jsx('<p>1 < 2</p>')).toBe('<p>{"1 < 2"}</p>');
  });
  it('pre mantiene gli a capo', () => {
    expect(jsx('<pre>\n  a\n    b</pre>')).toBe('<pre>{"  a\\n    b"}</pre>');
  });
});

describe('commenti, script e style', () => {
  it('commenti convertiti o tolti', () => {
    expect(jsx('<!-- titolo --><h1>a</h1>')).toBe('<>\n  {/* titolo */}\n  <h1>a</h1>\n</>');
    expect(jsx('<!-- titolo --><h1>a</h1>', { comments: false })).toBe('<h1>a</h1>');
    expect(jsx('<!-- */ -->')).toBe('<>\n  {/* * / */}\n</>');
  });
  it('gli script spariscono con un avviso, doctype ignorato', () => {
    const r = htmlToJsx('<!DOCTYPE html><div><script>a("</div>")</script></div>');
    expect(r.code).toBe('<div />\n');
    expect(r.warnings.map((w) => w.code)).toEqual(['scripts']);
  });
  it('il CSS finisce in un template literal', () => {
    expect(jsx('<style>a::after { content: "`${x}"; }</style>')).toBe('<style>{`\na::after { content: "\\`\\${x}"; }\n`}</style>');
  });
});

describe('struttura', () => {
  it('tag vuoti e chiusure facoltative', () => {
    expect(jsx('<div><br></br><img src=a.png></div>')).toBe('<div>\n  <br />\n  <br />\n  <img src="a.png" />\n</div>');
    expect(jsx('<table><tr><td>1<td>2<tr><td>3</table>').match(/<tr>/g)).toHaveLength(2);
    expect(parseMarkup('<p>a<div>b</div>')).toHaveLength(2);
  });
  it('tag aperti o chiusure spaiate', () => {
    expect(codes('<div><span>a</div>')).toEqual(['unclosed']);
    expect(codes('a</span>')).toEqual(['stray']);
    expect(codes('<sodipodi:namedview/>')).toEqual(['badTag']);
  });
  it('input vuoto o malformato senza eccezioni', () => {
    expect(jsx('')).toBe('');
    expect(jsx('   \n ')).toBe('');
    expect(() => jsx('<div class="a')).not.toThrow();
    expect(() => jsx('<!-- a')).not.toThrow();
    expect(() => jsx('<a b=')).not.toThrow();
  });
  it('limita la profondità', () => {
    expect(codes('<div>'.repeat(MAX_DEPTH + 50))).toContain('depth');
  });
});

describe('componente', () => {
  it('nome in PascalCase', () => {
    expect(componentName('icona-utente 2')).toBe('IconaUtente2');
    expect(componentName('3 città')).toBe('Citta');
    expect(componentName('***')).toBe('Component');
  });
  it('TypeScript con props sull’SVG', () => {
    expect(jsx('<svg width="1"/>', { component: true, name: 'logo' })).toBe(
      "import type { SVGProps } from 'react';\n\nexport default function Logo(props: SVGProps<SVGSVGElement>) {\n  return (\n    <svg width=\"1\" {...props} />\n  );\n}",
    );
  });
  it('i commenti accanto alla radice non tolgono le props', () => {
    expect(jsx('<!-- x --><svg/>', { component: true, typescript: false })).toBe(
      'export default function Component(props) {\n  return (\n    <>\n      {/* x */}\n      <svg {...props} />\n    </>\n  );\n}',
    );
  });
  it('senza TypeScript, rientro 4, e niente props con più radici', () => {
    expect(jsx('<div>a</div>', { component: true, typescript: false, indent: 4 })).toBe(
      'export default function Component(props) {\n    return (\n        <div {...props}>a</div>\n    );\n}',
    );
    expect(jsx('<p/><p/>', { component: true })).toBe(
      'export default function Component() {\n  return (\n    <>\n      <p />\n      <p />\n    </>\n  );\n}',
    );
  });
});
