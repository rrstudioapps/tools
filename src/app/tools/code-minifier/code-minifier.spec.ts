// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { beautifyCss, beautifyHtml, byteLength, indentString, minifyCss, minifyHtml, sizeStats, transform } from './code-minifier';

describe('minifyCss', () => {
  it('toglie commenti, spazi e l\'ultimo punto e virgola', () => {
    const css = `
      /* intestazione */
      body {
        margin : 0 auto;  /* centrato */
        color: red;
      }
      a  >  b , c ~ d { padding: 1px 2px; }
    `;
    expect(minifyCss(css)).toBe('body{margin:0 auto;color:red}a>b,c~d{padding:1px 2px}');
  });

  it('conserva i commenti /*! */', () => {
    const out = minifyCss('/*! licenza MIT */ a { color: red; } /* via */');
    expect(out).toBe('/*! licenza MIT */\na{color:red}');
  });

  it('non rompe le stringhe con ; } e spazi', () => {
    const css = 'a::after { content: "a;  b}  { c"; quotes: \'x  y\' ; }';
    expect(minifyCss(css)).toBe('a::after{content:"a;  b}  { c";quotes:\'x  y\'}');
  });

  it('gestisce stringhe con apici escapati', () => {
    expect(minifyCss('a{content:"he said \\"hi;\\"  ok" ;}')).toBe('a{content:"he said \\"hi;\\"  ok"}');
  });

  it('lascia intatti gli spazi attorno a + e - in calc()', () => {
    expect(minifyCss('a { width: calc( 100% - 2 * (10px + 5px) ); height: calc(1px + 2px); }')).toBe(
      'a{width:calc(100% - 2 * (10px + 5px));height:calc(1px + 2px)}',
    );
  });

  it('non toglie le unità dentro calc() né dagli zeri con unità non di lunghezza', () => {
    expect(minifyCss('a { width: calc(0px + 1em); margin: 0px 0em; transition: 0s; transform: rotate(0deg); }')).toBe(
      'a{width:calc(0px + 1em);margin:0 0;transition:0s;transform:rotate(0deg)}',
    );
  });

  it('accorcia i numeri: zeri inutili', () => {
    expect(minifyCss('a { opacity: 0.50; line-height: 1.0; margin: -0.5em 0.0px; width: 10.50px; top: 00.5px }')).toBe(
      'a{opacity:.5;line-height:1;margin:-.5em 0;width:10.5px;top:.5px}',
    );
  });

  it('lascia 0% e 0 nei keyframes e nei selettori', () => {
    expect(minifyCss('@keyframes x { 0% { opacity: 0 } 100.0% { opacity: 1.0 } } .w-0.5x{} #aabbcc{}')).toBe(
      '@keyframes x{0%{opacity:0}100.0%{opacity:1}}.w-0.5x{}#aabbcc{}',
    );
  });

  it('accorcia i colori solo quando è sicuro', () => {
    expect(minifyCss('a { color: #aabbcc; background: #FFFFFF; border-color: #aabbccdd; outline-color: #aabbcd; }')).toBe(
      'a{color:#abc;background:#FFF;border-color:#abcd;outline-color:#aabbcd}',
    );
  });

  it('non tocca i colori nei selettori (id), nei filtri IE e nelle proprietà personalizzate', () => {
    const css = '#aabbcc .x { filter: progid:DXImageTransform.Microsoft.gradient(startColorstr=#ffffff, endColorstr=#000000); --c: #aabbcc; --n: 0.50px }';
    expect(minifyCss(css)).toBe(
      '#aabbcc .x{filter:progid:DXImageTransform.Microsoft.gradient(startColorstr=#ffffff,endColorstr=#000000);--c:#aabbcc;--n:0.50px}',
    );
  });

  it('non tocca i selettori con attributi e numeri', () => {
    expect(minifyCss('a[data-x = "0.50"] , input[value=0.50] { color: #ffffff }')).toBe('a[data-x = "0.50"],input[value=0.50]{color:#fff}');
  });

  it('conserva gli url() non quotati, anche con ; e / (data URI)', () => {
    const css = 'a { background: url( data:image/png;base64,iVBOR/+0K==  ) no-repeat; b: url("x y.png") }';
    expect(minifyCss(css)).toBe('a{background:url(data:image/png;base64,iVBOR/+0K==) no-repeat;b:url("x y.png")}');
  });

  it('url() con parentesi escapate', () => {
    expect(minifyCss('a{background:url(a\\(1\\).png)}')).toBe('a{background:url(a\\(1\\).png)}');
  });

  it('@media: spazio dopo and, e tra le condizioni', () => {
    expect(minifyCss('@media screen and (min-width: 600px) and (max-width : 900px) { a { color: red; } }')).toBe(
      '@media screen and (min-width:600px) and (max-width:900px){a{color:red}}',
    );
    expect(minifyCss('@media (min-width:0.50em){a{b:c;}}')).toBe('@media (min-width:0.50em){a{b:c}}');
  });

  it('mantiene lo spazio del selettore discendente prima dei due punti', () => {
    expect(minifyCss('a :hover, a:hover { color: red; }')).toBe('a :hover,a:hover{color:red}');
  });

  it('custom properties: valori intatti (spazi compressi, zeri e colori no)', () => {
    expect(minifyCss(':root { --gap:  0px; --Color : #ffffff; --x: calc( 1px  +  2px ); }')).toBe(
      ':root{--gap:0px;--Color:#ffffff;--x:calc(1px + 2px)}',
    );
  });

  it('flex: lascia le unità', () => {
    expect(minifyCss('a { flex: 1 1 0px; flex-basis: 0px; width: 0px }')).toBe('a{flex:1 1 0px;flex-basis:0px;width:0}');
  });

  it('rimuove i ; doppi e le dichiarazioni vuote finali', () => {
    expect(minifyCss('a{color:red;;;}b{;}')).toBe('a{color:red}b{}');
  });

  it('input vuoto o solo commenti', () => {
    expect(minifyCss('')).toBe('');
    expect(minifyCss('  /* x */  ')).toBe('');
  });

  it('commento non chiuso e stringa non chiusa non vanno in ciclo', () => {
    expect(minifyCss('a{color:red} /* aperto')).toBe('a{color:red}');
    expect(minifyCss('a{content:"aperta}')).toBe('a{content:"aperta}');
  });

  it('un commento separa due parole come uno spazio', () => {
    expect(minifyCss('a/**/b{c:d/**/e}')).toBe('a b{c:d e}');
  });

  it('!important e pseudo-elementi', () => {
    expect(minifyCss('a::before { color : red !important ; }')).toBe('a::before{color:red !important}');
  });

  it('è idempotente', () => {
    const css = 'a { margin : 0px ; color: #ffffff; background: url(x.png) } @media (min-width: 1px) { b { c: calc(1px + 2px) } }';
    const once = minifyCss(css);
    expect(minifyCss(once)).toBe(once);
  });
});

describe('beautifyCss', () => {
  it('una dichiarazione per riga con indentazione', () => {
    const css = 'a,b{color:red;margin:0 auto}@media (min-width:600px){c{d:e}}';
    expect(beautifyCss(css, '  ')).toBe(
      ['a,', 'b {', '  color: red;', '  margin: 0 auto;', '}', '', '@media (min-width: 600px) {', '  c {', '    d: e;', '  }', '}'].join('\n'),
    );
  });

  it('usa tabulazioni e quattro spazi', () => {
    expect(beautifyCss('a{b:c}', '\t')).toBe('a {\n\tb: c;\n}');
    expect(beautifyCss('a{b:c}', indentString('4'))).toBe('a {\n    b: c;\n}');
  });

  it('non rompe stringhe, url e calc', () => {
    const out = beautifyCss('a{content:"a;}{,b";background:url(data:x/y;base64,AA==);width:calc(1px + 2px)}', '  ');
    expect(out).toBe('a {\n  content: "a;}{,b";\n  background: url(data:x/y;base64,AA==);\n  width: calc(1px + 2px);\n}');
  });

  it('combinatori nei selettori e valori con virgole', () => {
    expect(beautifyCss('a>b~c{font-family:a,b,c}', '  ')).toBe('a > b ~ c {\n  font-family: a, b, c;\n}');
  });

  it('i commenti si conservano su riga propria', () => {
    expect(beautifyCss('/* x */a{b:c;/* y */d:e}', '  ')).toBe('/* x */\na {\n  b: c;\n  /* y */\n  d: e;\n}');
  });

  it('blocchi vuoti e pseudo-classi', () => {
    expect(beautifyCss('a:hover{}b :not(.c){d:e}', '  ')).toBe('a:hover {}\n\nb :not(.c) {\n  d: e;\n}');
  });

  it('beautify poi minify dà lo stesso risultato del minify diretto', () => {
    const css = 'a{margin:0px;color:#ffffff}@media (min-width:600px){b{c:calc(1px + 2px);d:url(x.png)}}';
    expect(minifyCss(beautifyCss(css, '  '))).toBe(minifyCss(css));
  });
});

describe('minifyHtml', () => {
  it('toglie i commenti e comprime gli spazi tra blocchi', () => {
    const html = `<!DOCTYPE html>
<html>
  <body>
    <!-- commento -->
    <div>
      <p>  Ciao   mondo  </p>
    </div>
  </body>
</html>`;
    expect(minifyHtml(html)).toBe('<!DOCTYPE html><html><body><div><p>Ciao mondo</p></div></body></html>');
  });

  it('mantiene uno spazio tra elementi inline', () => {
    expect(minifyHtml('<p><b>uno</b>   <i>due</i> <a href="#">tre</a>\n e fine</p>')).toBe('<p><b>uno</b> <i>due</i> <a href="#">tre</a> e fine</p>');
  });

  it('non tocca i commenti condizionali', () => {
    const html = '<!--[if IE]><p>IE</p><![endif]--><!-- via --><p>a</p><!--<![endif]-->';
    expect(minifyHtml(html)).toBe('<!--[if IE]><p>IE</p><![endif]--><p>a</p><!--<![endif]-->');
  });

  it('lascia identici pre, textarea, script e style', () => {
    const html = '<div>\n<pre>  a\n   b  <b>x</b>\n</pre>\n<textarea>\n  uno\n  due\n</textarea>\n<script>\n  var a = 1;   // <b>\n  if (a < 2) { }\n</script>\n<style>\n  a  {  color : red  }\n</style>\n</div>';
    expect(minifyHtml(html)).toBe(
      '<div><pre>  a\n   b  <b>x</b>\n</pre><textarea>\n  uno\n  due\n</textarea><script>\n  var a = 1;   // <b>\n  if (a < 2) { }\n</script><style>\n  a  {  color : red  }\n</style></div>',
    );
  });

  it('il contenuto di script resta uguale anche con commenti HTML e tag finti', () => {
    const js = 'document.write("<!-- x -->  <div>  </div>");\n  var s = "</scr" + "ipt>";';
    expect(minifyHtml(`<script>${js}</script>`)).toBe(`<script>${js}</script>`);
  });

  it('normalizza gli spazi tra gli attributi ma non i valori', () => {
    expect(minifyHtml('<a   href = "a  b.html"\n  class=x   title=\'t  t\'  hidden >x</a>')).toBe('<a href="a  b.html" class=x title=\'t  t\' hidden>x</a>');
  });

  it('un > dentro un valore di attributo non chiude il tag', () => {
    expect(minifyHtml('<a title="a > b" href=x>ok</a>')).toBe('<a title="a > b" href=x>ok</a>');
  });

  it('non collassa lo spazio non divisibile', () => {
    expect(minifyHtml('<p>a  b</p>')).toBe('<p>a  b</p>');
  });

  it('tag auto-chiusi e void', () => {
    expect(minifyHtml('<p>a<br />  b<img src=x  />  c</p>')).toBe('<p>a<br/>b<img src=x/> c</p>');
  });

  it('un < nel testo non è un tag', () => {
    expect(minifyHtml('<p>1 < 2 &amp;&amp; 3 > 2</p>')).toBe('<p>1 < 2 &amp;&amp; 3 > 2</p>');
  });

  it('input vuoto, tag non chiuso e commento non chiuso', () => {
    expect(minifyHtml('')).toBe('');
    expect(minifyHtml('<div id=a')).toBe('<div id=a>');
    // valore non chiuso: il tag si chiude comunque, senza andare in ciclo
    expect(minifyHtml('<div class="a')).toBe('<div class="a>');
    expect(minifyHtml('<p>a</p><!-- aperto')).toBe('<p>a</p>');
  });

  it('tiene lo spazio tra due testi separati da uno script', () => {
    expect(minifyHtml('<p>ciao <script>a()</script> mondo</p>')).toBe('<p>ciao <script>a()</script>mondo</p>');
    expect(minifyHtml('<p>ciao<script>a()</script> mondo</p>')).toBe('<p>ciao<script>a()</script> mondo</p>');
    expect(minifyHtml('<p>ciao <script>a()</script> </p>')).toBe('<p>ciao<script>a()</script></p>');
    expect(minifyHtml('<b>x</b> <script>a()</script> <i>y</i>')).toBe('<b>x</b> <script>a()</script><i>y</i>');
    expect(minifyHtml('<head>\n <meta a>\n <script>a()</script>\n <link b>\n</head>')).toBe('<head><meta a><script>a()</script><link b></head>');
  });
  it('script non chiuso: il resto è contenuto', () => {
    expect(minifyHtml('<script>  a  b')).toBe('<script>  a  b');
  });

  it('è idempotente', () => {
    const html = '<div> <p>a  <b>b</b> </p> <!-- x --> <pre> a </pre></div>';
    const once = minifyHtml(html);
    expect(minifyHtml(once)).toBe(once);
  });
});

describe('beautifyHtml', () => {
  it('un blocco per riga con indentazione', () => {
    const html = '<!DOCTYPE html><html><head><title>T</title><meta charset="utf-8"></head><body><div><p>Ciao <b>mondo</b></p><ul><li>a</li><li>b</li></ul></div></body></html>';
    expect(beautifyHtml(html, '  ')).toBe(
      [
        '<!DOCTYPE html>',
        '<html>',
        '  <head>',
        '    <title>T</title>',
        '    <meta charset="utf-8">',
        '  </head>',
        '  <body>',
        '    <div>',
        '      <p>Ciao <b>mondo</b></p>',
        '      <ul>',
        '        <li>a</li>',
        '        <li>b</li>',
        '      </ul>',
        '    </div>',
        '  </body>',
        '</html>',
      ].join('\n'),
    );
  });

  it('usa la tabulazione', () => {
    expect(beautifyHtml('<div><p>a</p></div>', '\t')).toBe('<div>\n\t<p>a</p>\n</div>');
  });

  it('pre e script restano identici, style viene formattato', () => {
    const out = beautifyHtml('<div><pre>  a\n  b</pre><script>var a=1;\n  b()</script><style>a{b:c}</style></div>', '  ');
    expect(out).toBe('<div>\n  <pre>  a\n  b</pre>\n  <script>var a=1;\n  b()</script>\n  <style>\n    a {\n      b: c;\n    }\n  </style>\n</div>');
  });

  it('i commenti restano su riga propria', () => {
    expect(beautifyHtml('<div><!-- x --><p>a</p></div>', '  ')).toBe('<div>\n  <!-- x -->\n  <p>a</p>\n</div>');
  });

  it('il minify del formattato è uguale al minify diretto', () => {
    const html = '<div><p>Ciao <b>a</b> <i>b</i></p><pre> x </pre><ul><li>1</li></ul></div>';
    expect(minifyHtml(beautifyHtml(html, '  '))).toBe(minifyHtml(html));
  });
});

describe('statistiche e transform', () => {
  it('conta i byte UTF-8 e la percentuale', () => {
    expect(byteLength('aé€😀')).toBe(1 + 2 + 3 + 4);
    expect(sizeStats('a'.repeat(200), 'a'.repeat(50))).toEqual({ before: 200, after: 50, saved: 150, percent: 75 });
    expect(sizeStats('', '')).toEqual({ before: 0, after: 0, saved: 0, percent: 0 });
    expect(sizeStats('ab', 'abcd').percent).toBe(-100);
  });

  it('transform sceglie la funzione giusta e limita l\'ingresso', () => {
    expect(transform('css', 'minify', 'a { b : c }', '2')).toBe('a{b:c}');
    expect(transform('html', 'minify', '<p> a </p>', '2')).toBe('<p>a</p>');
    expect(transform('css', 'beautify', 'a{b:c}', 'tab')).toBe('a {\n\tb: c;\n}');
    expect(transform('html', 'beautify', '<div><p>a</p></div>', '4')).toBe('<div>\n    <p>a</p>\n</div>');
  });
});
