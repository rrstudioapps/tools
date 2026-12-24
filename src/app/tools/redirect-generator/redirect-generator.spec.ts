// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_RULES, buildRules, decodePath, formatRules, normalizeSite, type Options, type Target } from './redirect-generator';

const opts: Options = { code: 301, site: '', flatten: true };
const build = (text: string, o: Partial<Options> = {}) => buildRules(text, { ...opts, ...o });
const codes = (text: string, o: Partial<Options> = {}) => build(text, o).issues.map((i) => i.code);
const out = (text: string, target: Target) => formatRules(build(text).rules, target).text;

describe('lettura', () => {
  it('accetta spazi, frecce, virgole e codice per riga', () => {
    const r = build('# commento\n/a /b\n/c -> /d 302\n/e,/f\n/g;/h;308').rules;
    expect(r.map((x) => [x.path, x.to, x.code])).toEqual([['/a', '/b', 301], ['/c', '/d', 302], ['/e', '/f', 301], ['/g', '/h', 308]]);
  });
  it('non spezza le virgole dentro un percorso', () => {
    expect(build('/a,b /c').rules[0].path).toBe('/a,b');
  });
  it('rifiuta righe, codici e indirizzi errati', () => {
    expect(codes('/solo')).toContain('line');
    expect(codes('/a /b 200')).toContain('status');
    expect(codes('vecchio /b')).toContain('from');
    expect(codes('//evil.com /b')).toContain('from');
    expect(codes('/a%0Ab /b')).toContain('from');
    expect(codes('/a javascript:alert(1)')).toContain('to');
    expect(codes('/a#x /b')).toContain('fromHash');
  });
  it('limita il numero di regole', () => {
    const text = Array.from({ length: MAX_RULES + 1 }, (_, i) => `/a${i} /b`).join('\n');
    const r = build(text);
    expect(r.rules).toHaveLength(MAX_RULES);
    expect(r.issues.map((i) => i.code)).toContain('tooMany');
  });
  it('usa il dominio di partenza per riconoscere le destinazioni interne', () => {
    const r = build('https://a.it/x https://a.it/y\n/y /z');
    expect(r.rules.find((x) => x.path === '/x')?.to).toBe('/z');
    expect(build('/x https://a.it/y', { site: 'a.it' }).rules[0].to).toBe('/y');
    expect(build('/x https://b.it/y', { site: 'a.it' }).rules[0].to).toBe('https://b.it/y');
    expect(codes('https://a.it/x /1\nhttps://b.it/y /2')).toContain('hosts');
    expect(normalizeSite('https://www.a.it/percorso')).toBe('www.a.it');
    expect(decodePath('/%E0%A4%A')).toBeNull();
  });
});

describe('doppioni, catene, cicli', () => {
  it('riconosce lo stesso indirizzo scritto con codifiche diverse', () => {
    expect(codes('/citt%c3%a0 /b\n/città /b\n/%61bc /d\n/abc /d').filter((c) => c === 'duplicate')).toHaveLength(2);
  });
  it('toglie i doppioni e segnala i conflitti', () => {
    expect(codes('/a /b\n/a /b')).toContain('duplicate');
    const r = build('/a /b\n/a /c');
    expect(r.issues.map((i) => i.code)).toContain('conflict');
    expect(r.rules).toHaveLength(1);
  });
  it('accorcia le catene', () => {
    const r = build('/a /b\n/b /c\n/c /d');
    expect(r.rules.map((x) => x.to)).toEqual(['/d', '/d', '/d']);
    expect(r.issues.filter((i) => i.code === 'chainFixed')).toHaveLength(2);
    expect(build('/a /b\n/b /c', { flatten: false }).rules[0].to).toBe('/b');
    expect(codes('/a /b\n/b /c', { flatten: false })).toContain('chain');
  });
  it('non rende permanente un salto temporaneo', () => {
    expect(build('/a /b\n/b /c 302').rules[0]).toMatchObject({ to: '/c', code: 302 });
    expect(build('/a /b 308\n/b /c 307').rules[0].code).toBe(307);
  });
  it('esclude i cicli e le regole che ci finiscono dentro', () => {
    expect(codes('/a /a')).toContain('self');
    const r = build('/x /a\n/a /b\n/b /a\n/ok /fine');
    expect(r.rules.map((x) => x.path)).toEqual(['/ok']);
    expect(r.issues.map((i) => i.code).sort()).toEqual(['cycle', 'intoCycle']);
    expect(r.issues.find((i) => i.code === 'cycle')?.value).toBe('/a → /b → /a');
  });
  it('una regola senza query vale per ogni query', () => {
    expect(codes('/a /a?x=1')).toContain('self');
    expect(build('/p?id=1 /p').rules).toHaveLength(1);
  });
});

describe('formati', () => {
  it('Apache: percorso decodificato, escape e query', () => {
    expect(out('/vecchio%20nome.html /nuovo%20nome', 'apache')).toBe('RewriteEngine On\nRewriteRule "^vecchio nome\\.html$" /nuovo\\%20nome [R=301,L,NE]\n');
    expect(out('/p?id=1 /n', 'apache')).toBe('RewriteEngine On\nRewriteCond %{QUERY_STRING} ^id=1$\nRewriteRule ^p$ /n [R=301,L,NE,QSD]\n');
    expect(out('/ /home', 'apache')).toContain('RewriteRule ^$ /home [R=301,L,NE]');
  });
  it('nginx: location esatta, query conservata e if per le query', () => {
    expect(out('/a /b', 'nginx')).toBe('location = /a { return 301 /b$is_args$args; }\n');
    expect(out('/a /b?z=1', 'nginx')).toBe('location = /a { return 301 /b?z=1; }\n');
    expect(out('/a /b#s', 'nginx')).toBe('location = /a { return 301 /b$is_args$args#s; }\n');
    expect(out('/p?id=1 /n$x 302', 'nginx')).toBe('if ($request_uri = "/p?id=1") { return 302 /n%24x; }\n');
    expect(out('/a%20b;c /d', 'nginx')).toBe('location = "/a b;c" { return 301 /d$is_args$args; }\n');
  });
  it('Netlify e Cloudflare', () => {
    expect(out('/a https://b.it/c 302', 'cloudflare')).toBe('/a https://b.it/c 302\n');
    expect(out('/s?id=1&v=2 /n', 'netlify')).toBe('/s id=1 v=2 /n 301\n');
    const cf = formatRules(build('/s?id=1 /n\n/b /c').rules, 'cloudflare');
    expect(cf.text).toBe('/b /c 301\n');
    expect(cf.issues.map((i) => i.code)).toEqual(['cfQuery']);
    expect(formatRules(build('/s?flag /n').rules, 'netlify').issues.map((i) => i.code)).toEqual(['ntQuery']);
    expect(formatRules(build('/a/* /n').rules, 'netlify').issues.map((i) => i.code)).toEqual(['splat']);
  });
  it('senza regole non produce nulla', () => {
    for (const t of ['apache', 'nginx', 'cloudflare', 'netlify'] as const) expect(formatRules([], t).text).toBe('');
  });
});
