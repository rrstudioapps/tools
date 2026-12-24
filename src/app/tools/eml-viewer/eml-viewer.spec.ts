// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { FRAME_CSP, sanitizeEmailHtml } from './eml-html';
import {
  MAX_PARTS, cleanFileName, decodeQuotedPrintable, decodeWords, isRiskyName, parseAuthResults, parseEmail, parseParams, parseReceived, splitMultipart,
  type Email,
} from './eml-viewer';

const enc = (s: string) => new TextEncoder().encode(s);
function read(s: string): Email {
  const r = parseEmail(enc(s));
  if (!r.ok) throw new Error(r.error);
  return r.email;
}

describe('RFC 2047', () => {
  it('decodifica gli esempi della sezione 8', () => {
    expect(decodeWords('=?US-ASCII?Q?Keith_Moore?= <moore@cs.utk.edu>')).toBe('Keith Moore <moore@cs.utk.edu>');
    expect(decodeWords('=?ISO-8859-1?Q?Keld_J=F8rn_Simonsen?= <keld@dkuug.dk>')).toBe('Keld Jørn Simonsen <keld@dkuug.dk>');
    expect(decodeWords('=?ISO-8859-1?Q?Andr=E9?= Pirard <PIRARD@vm1.ulg.ac.be>')).toBe('André Pirard <PIRARD@vm1.ulg.ac.be>');
    expect(decodeWords('=?ISO-8859-1?B?SWYgeW91IGNhbiByZWFkIHRoaXMgeW8=?= =?ISO-8859-2?B?dSB1bmRlcnN0YW5kIHRoZSBleGFtcGxlLg==?=')).toBe(
      'If you can read this you understand the example.',
    );
  });
  it('tratta gli spazi come nella tabella della sezione 8', () => {
    expect(decodeWords('(=?ISO-8859-1?Q?a?=)')).toBe('(a)');
    expect(decodeWords('(=?ISO-8859-1?Q?a?= b)')).toBe('(a b)');
    expect(decodeWords('(=?ISO-8859-1?Q?a?=  =?ISO-8859-1?Q?b?=)')).toBe('(ab)');
    expect(decodeWords('(=?ISO-8859-1?Q?a_b?=)')).toBe('(a b)');
  });
  it('unisce un carattere spezzato fra due parole', () => {
    expect(decodeWords('=?utf-8?Q?=C3?= =?utf-8?Q?=A8?=')).toBe('è');
  });
});

describe('quoted-printable e parametri', () => {
  it('toglie interruzioni morbide e spazi finali', () => {
    expect(new TextDecoder().decode(decodeQuotedPrintable("Now's the time =\r\nfor all folk =  \r\nto come.=3D =ZZ"))).toBe("Now's the time for all folk to come.= =ZZ");
  });
  it('ricompone l’esempio di RFC 2231', () => {
    const p = parseParams("application/x-stuff; title*0*=us-ascii'en'This%20is%20even%20more%20; title*1*=%2A%2A%2Afun%2A%2A%2A%20; title*2=\"isn't it!\"");
    expect(p.value).toBe('application/x-stuff');
    expect(p.params.get('title')).toBe("This is even more ***fun*** isn't it!");
  });
  it('rispetta i punti e virgola fra virgolette', () => {
    expect(parseParams('attachment; filename="a;b \\"c\\".txt"').params.get('filename')).toBe('a;b "c".txt');
  });
});

const RFC2046 = [
  'From: Nathaniel Borenstein <nsb@bellcore.com>',
  'To: Ned Freed <ned@innosoft.com>',
  'Date: Sun, 21 Mar 1993 23:56:48 -0800 (PST)',
  'Subject: Sample message',
  'MIME-Version: 1.0',
  'Content-type: multipart/mixed; boundary="simple boundary"',
  '',
  'This is the preamble.  It is to be ignored.',
  '',
  '--simple boundary',
  '',
  'This is implicitly typed plain US-ASCII text.',
  'It does NOT end with a linebreak.',
  '--simple boundary',
  'Content-type: text/plain; charset=us-ascii',
  '',
  'This is explicitly typed plain US-ASCII text.',
  'It DOES end with a linebreak.',
  '',
  '--simple boundary--',
  '',
  'This is the epilogue.  It is also to be ignored.',
].join('\r\n');

describe('MIME', () => {
  it('legge l’esempio di RFC 2046 senza preambolo ed epilogo', () => {
    const e = read(RFC2046);
    expect(e.subject).toBe('Sample message');
    expect(e.text).toBe(
      'This is implicitly typed plain US-ASCII text.\nIt does NOT end with a linebreak.\n\nThis is explicitly typed plain US-ASCII text.\nIt DOES end with a linebreak.\n',
    );
    expect(e.attachments).toHaveLength(0);
  });
  it('accetta LF semplici e messaggi troncati', () => {
    expect(splitMultipart('--x\nA: 1\n\nuno\n--x\n\ndue', 'x')).toEqual(['A: 1\n\nuno', '\ndue']);
    expect(splitMultipart('nessun delimitatore --x qui', 'x')).toEqual([]);
  });
  it('separa testo, HTML e allegati in un multipart annidato', () => {
    const e = read(
      [
        'Subject: =?utf-8?B?UHJvdmEgw6g=?=',
        'Content-Type: multipart/mixed; boundary=a',
        '',
        '--a',
        'Content-Type: multipart/alternative; boundary=b',
        '',
        '--b',
        'Content-Type: text/plain; charset=iso-8859-1',
        'Content-Transfer-Encoding: quoted-printable',
        '',
        'Citt=E0',
        '--b',
        'Content-Type: text/html; charset=utf-8',
        'Content-Transfer-Encoding: base64',
        '',
        'PHA+Y2lhbzwvcD4=',
        '--b--',
        '--a',
        'Content-Type: application/pdf; name="x.pdf"',
        "Content-Disposition: attachment; filename*=utf-8''relazione%20%C3%A8.pdf",
        'Content-Transfer-Encoding: base64',
        '',
        'JVBERg==',
        '--a--',
      ].join('\r\n'),
    );
    expect(e.subject).toBe('Prova è');
    expect(e.text).toBe('Città');
    expect(e.html).toBe('<p>ciao</p>');
    expect(e.attachments.map((a) => [a.name, a.type, a.size])).toEqual([['relazione è.pdf', 'application/pdf', 4]]);
  });
  it('si ferma sui limiti', () => {
    const many = 'Subject: x\nContent-Type: multipart/mixed; boundary=a\n\n' + '--a\n\nx\n'.repeat(MAX_PARTS + 50) + '--a--\n';
    expect(read(many).truncated).toBe(true);
    let deep = 'fine';
    for (let i = 30; i > 0; i--) deep = `Content-Type: multipart/mixed; boundary=b${i}\n\n--b${i}\n${deep}\n--b${i}--`;
    expect(read('Subject: x\n' + deep).truncated).toBe(true);
  });
  it('rifiuta vuoto, .msg e file qualunque', () => {
    expect(parseEmail(new Uint8Array())).toEqual({ ok: false, error: 'empty' });
    expect(parseEmail(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1]))).toEqual({ ok: false, error: 'msg' });
    expect(parseEmail(enc('ciao mondo'))).toEqual({ ok: false, error: 'notEmail' });
  });
  it('segnala i messaggi cifrati', () => {
    expect(read('Subject: x\nContent-Type: application/pkcs7-mime\n\nAAAA').encrypted).toBe(true);
  });
});

describe('nomi degli allegati', () => {
  it('toglie percorsi, controlli di direzione e punti iniziali', () => {
    expect(cleanFileName('../../etc/passwd')).toBe('_.._etc_passwd');
    expect(cleanFileName('fattura\u202Efdp.exe')).toBe('fattura_fdp.exe');
    expect(cleanFileName('a'.repeat(300) + '.pdf')).toHaveLength(150);
  });
  it('riconosce le estensioni pericolose', () => {
    expect(isRiskyName('foto.jpg.EXE')).toBe(true);
    expect(isRiskyName('pagina.html')).toBe(true);
    expect(isRiskyName('relazione.pdf')).toBe(false);
  });
});

describe('Received e Authentication-Results', () => {
  const h = (name: string, value: string) => ({ name, value });
  it('ordina i passaggi dal più vecchio e calcola i ritardi', () => {
    const hops = parseReceived([
      h('Received', 'from mx.example.org (mx.example.org [203.0.113.7]) by in.example.com (Postfix) with ESMTPS; Thu, 5 Mar 2026 10:00:05 +0100 (CET)'),
      h('Received', 'from pc (unknown [198.51.100.2]) by mx.example.org with ESMTPA id 1; Thu, 5 Mar 2026 09:00:00 +0000'),
    ]);
    expect(hops.map((x) => [x.from, x.by, x.protocol, x.ip, x.delay])).toEqual([
      ['pc', 'mx.example.org', 'ESMTPA', '198.51.100.2', null],
      ['mx.example.org', 'in.example.com', 'ESMTPS', '203.0.113.7', 5],
    ]);
  });
  it('legge gli esiti di RFC 8601', () => {
    const r = parseAuthResults([
      h('Authentication-Results', 'example.com; spf=pass (ok; davvero) smtp.mailfrom=example.net; dkim=fail header.d=example.net; dmarc=none header.from=example.net'),
      h('Authentication-Results', 'example.org 1; none'),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].server).toBe('example.com');
    expect(r[0].checks.map((c) => `${c.method}=${c.result}`)).toEqual(['spf=pass', 'dkim=fail', 'dmarc=none']);
    expect(r[0].checks[1].detail).toBe('header.d=example.net');
  });
});

describe('HTML ostile', () => {
  const hostile = `<html><head>
    <meta http-equiv="refresh" content="0;url=https://evil.example/r">
    <link rel="dns-prefetch" href="//evil.example"><link rel="stylesheet" href="https://evil.example/a.css">
    <base href="https://evil.example/">
    <style>@import url(https://evil.example/b.css); p { background: url('https://evil.example/c.png') }</style></head>
    <body background="https://evil.example/d.png" onload="x()">
    <script>alert(1)</script><iframe src="https://evil.example/f"></iframe><svg><a href="https://evil.example/s">s</a></svg>
    <form action="https://evil.example/post"><input name="p"><p>dentro il form</p></form>
    <a href="https://evil.example/login" onclick="x()">La tua banca</a>
    <a href="javascript:alert(1)">j</a>
    <img src="https://evil.example/pixel.gif" width="1" height="1"><img src="cid:logo@x" alt="logo"><img src="/relativa.png">
    <div style="background-image:url(//evil.example/e.png)">ciao &lt;b&gt;</div></body></html>`;
  const out = sanitizeEmailHtml(hostile, new Map([['logo@x', 'data:image/png;base64,AAAA']]));

  it('non lascia niente che carichi, navighi o esegua', () => {
    const doc = new DOMParser().parseFromString(out.document, 'text/html');
    expect(doc.querySelectorAll('script, iframe, svg, form, input, link, base, meta[http-equiv="refresh"], [href], [action], [onclick], [onload], [background]')).toHaveLength(0);
    expect(Array.from(doc.images, (i) => i.getAttribute('src'))).toEqual([null, 'data:image/png;base64,AAAA', null]);
    const withoutTitles = out.document.replace(/ title="[^"]*"/g, '');
    expect(withoutTitles).not.toContain('evil.example');
    expect(withoutTitles).not.toContain('javascript:');
  });
  it('tiene testo e CSP e riporta i collegamenti', () => {
    expect(out.document).toContain(FRAME_CSP);
    expect(out.document).toContain('dentro il form');
    expect(out.document).toContain('ciao &lt;b&gt;');
    expect(out.links.map((l) => l.url)).toEqual(['https://evil.example/login', 'javascript:alert(1)']);
    expect(out.links[0].text).toBe('La tua banca');
  });
  it('conta le risorse remote bloccate', () => {
    // meta refresh, due link, @import, url() nello stile, sfondo del body, iframe, pixel, url() in linea
    expect(out.blocked).toBe(9);
  });
  it('non degenera su CSS costruito per rallentare', () => {
    const css = 'url(' + ' '.repeat(200_000) + 'url('.repeat(50_000);
    expect(sanitizeEmailHtml(`<p style="${css}">x</p>`, new Map()).document).toContain('x');
  });
  it('non si rompe con annidamenti profondi e cid sbagliati', () => {
    expect(sanitizeEmailHtml('<div>'.repeat(2000) + 'x', new Map()).document).toContain('x');
    expect(sanitizeEmailHtml('<img src="cid:%">', new Map()).document).toContain('<img>');
  });
});
