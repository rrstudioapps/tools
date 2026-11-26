// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  AI_CRAWLERS, MAX_SITEMAP_URLS, aiGroup, buildRobots, buildSitemap, emptyGroup, escapeXml, hasAiGroup, isAbsoluteUrl, isValidLastmod,
  isValidPriority, lintRobots, parseGroups, type RobotsGroup, type SitemapOptions,
} from './robots-txt-generator';

const g = (o: Partial<RobotsGroup>): RobotsGroup => ({ ...emptyGroup(), ...o });
const noOpts: SitemapOptions = { lastmod: '', changefreq: '', priority: '' };
const codes = (x: { code: string }[]): string[] => x.map((i) => i.code);

describe('buildRobots', () => {
  it('vuoto senza gruppi né sitemap', () => {
    expect(buildRobots([], '')).toBe('');
    expect(buildRobots([g({ agents: '  ' })], '')).toBe('');
  });
  it('gruppo senza regole = Disallow vuoto', () => {
    expect(buildRobots([emptyGroup()], '')).toBe('User-agent: *\nDisallow:\n');
  });
  it('ordine, Crawl-delay, righe vuote e duplicati ignorati, sitemap in fondo', () => {
    const t = buildRobots(
      [g({ agents: 'Googlebot\nGooglebot\n', disallow: '/admin/\n\n/admin/\n/tmp/', allow: '/admin/public/', crawlDelay: ' 10 ' }), g({ agents: 'Bingbot', disallow: '/' })],
      'https://a.it/sitemap.xml\r\nhttps://a.it/sitemap.xml',
    );
    expect(t).toBe(
      'User-agent: Googlebot\nAllow: /admin/public/\nDisallow: /admin/\nDisallow: /tmp/\nCrawl-delay: 10\n\n' +
        'User-agent: Bingbot\nDisallow: /\n\nSitemap: https://a.it/sitemap.xml\n',
    );
  });
});

describe('preset AI', () => {
  it('blocca tutti i crawler e viene riconosciuto', () => {
    const grp = aiGroup();
    expect(grp.agents.split('\n')).toEqual([...AI_CRAWLERS]);
    expect(buildRobots([grp], '')).toContain('User-agent: GPTBot\nUser-agent: ChatGPT-User');
    expect(hasAiGroup([emptyGroup(), grp])).toBe(true);
    expect(hasAiGroup([emptyGroup()])).toBe(false);
    expect(hasAiGroup([{ ...grp, disallow: '/x' }])).toBe(false);
  });
});

describe('lintRobots', () => {
  it('nessun problema su un file corretto', () => {
    expect(lintRobots([g({ disallow: '/admin/', allow: '/*.css', crawlDelay: '2.5' })], 'https://a.it/s.xml')).toEqual([]);
  });
  it('percorsi senza / e con spazi', () => {
    const i = lintRobots([g({ disallow: 'admin\n/ok\n/a b', allow: 'img' })], '');
    expect(i.filter((x) => x.code === 'path').map((x) => x.value)).toEqual(['admin', 'img']);
    expect(codes(i)).toContain('pathSpace');
  });
  it('user-agent mancante o non valido', () => {
    expect(codes(lintRobots([g({ agents: '' })], ''))).toEqual(['noAgent']);
    expect(codes(lintRobots([g({ agents: 'Bad Bot' })], ''))).toEqual(['badAgent']);
    expect(codes(lintRobots([g({ agents: 'User-agent: x' })], ''))).toContain('badAgent');
  });
  it('crawl-delay non valido', () => {
    for (const d of ['-1', 'abc', '1,5', '999999']) expect(codes(lintRobots([g({ crawlDelay: d })], ''))).toEqual(['delay']);
    expect(lintRobots([g({ crawlDelay: '0' })], '')).toEqual([]);
  });
  it('sitemap non assoluti', () => {
    const i = lintRobots([g({})], '/sitemap.xml\nhttps://a.it/s.xml\nftp://a.it/s\nhttp://');
    expect(i.filter((x) => x.code === 'sitemap').map((x) => x.value)).toEqual(['/sitemap.xml', 'ftp://a.it/s', 'http://']);
  });
  it('blocco totale, agenti ripetuti, conflitto', () => {
    expect(codes(lintRobots([g({ disallow: '/' })], ''))).toEqual(['blockAll']);
    expect(lintRobots([g({ disallow: '/', allow: '/pub/' })], '')).toEqual([]);
    expect(codes(lintRobots([g({ agents: 'Bot' }), g({ agents: 'bot' })], ''))).toEqual(['dupAgent']);
    expect(codes(lintRobots([g({ disallow: '/x', allow: '/x' })], ''))).toEqual(['conflict']);
  });
  it('troppi gruppi', () => {
    expect(codes(lintRobots(Array.from({ length: 31 }, (_, i) => g({ agents: 'a' + i })), ''))).toContain('tooManyGroups');
  });
});

describe('parseGroups', () => {
  it('accetta il JSON valido e scarta il resto', () => {
    const grp = g({ agents: 'X', disallow: '/y' });
    expect(parseGroups(JSON.stringify([grp]))).toEqual([grp]);
    expect(parseGroups('non json')).toEqual([]);
    expect(parseGroups('{"a":1}')).toEqual([]);
    expect(parseGroups('[1,null,{"agents":5}]')).toEqual([{ agents: '', disallow: '', allow: '', crawlDelay: '' }]);
  });
});

describe('escapeXml e validatori', () => {
  it('escape dei cinque caratteri', () => {
    expect(escapeXml(`a&b<c>"d"'e'`)).toBe('a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;');
  });
  it('isAbsoluteUrl', () => {
    expect(isAbsoluteUrl('https://a.it/x')).toBe(true);
    expect(isAbsoluteUrl('//a.it/x')).toBe(false);
    expect(isAbsoluteUrl('www.a.it')).toBe(false);
  });
  it('lastmod', () => {
    for (const ok of ['2026-11-26', '2026-02-28', '2024-02-29', '2026-11-26T10:30:00Z', '2026-11-26T10:30:00+01:00']) expect(isValidLastmod(ok)).toBe(true);
    for (const bad of ['2026-02-30', '2026-13-01', '26-11-2026', '2026-11-26T25:00:00Z', '2026-11-26T10:30:00', '']) expect(isValidLastmod(bad)).toBe(false);
  });
  it('priority', () => {
    for (const ok of ['0', '1', '0.5', '1.0', '0,8']) expect(isValidPriority(ok)).toBe(true);
    for (const bad of ['1.1', '-0.1', 'a', '2', '.5']) expect(isValidPriority(bad)).toBe(false);
  });
});

describe('buildSitemap', () => {
  it('vuoto', () => {
    expect(buildSitemap('  \n\n', noOpts)).toEqual({ xml: '', count: 0, issues: [], bytes: 0 });
  });
  it('struttura base senza campi facoltativi', () => {
    const r = buildSitemap('https://a.it/\nhttps://a.it/b', noOpts);
    expect(r.count).toBe(2);
    expect(r.xml).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        '  <url>\n    <loc>https://a.it/</loc>\n  </url>\n  <url>\n    <loc>https://a.it/b</loc>\n  </url>\n</urlset>\n',
    );
    expect(r.bytes).toBe(new TextEncoder().encode(r.xml).length);
  });
  it('lastmod, changefreq e priority (anche con virgola)', () => {
    const r = buildSitemap('https://a.it/', { lastmod: '2026-11-26', changefreq: 'weekly', priority: '0,8' });
    expect(r.xml).toContain('<lastmod>2026-11-26</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>');
    expect(r.issues).toEqual([]);
  });
  it('valori facoltativi non validi: errore e campo omesso', () => {
    const r = buildSitemap('https://a.it/', { lastmod: '2026-02-30', changefreq: '', priority: '3' });
    expect(codes(r.issues)).toEqual(['lastmod', 'priority']);
    expect(r.xml).not.toContain('lastmod');
    expect(r.xml).not.toContain('priority');
    expect(r.count).toBe(1);
  });
  it('escape XML e codifica dei caratteri non ASCII', () => {
    const r = buildSitemap('https://a.it/p?a=1&b=2\nhttps://a.it/città\nhttps://a.it/x?q=<y>', noOpts);
    expect(r.xml).toContain('<loc>https://a.it/p?a=1&amp;b=2</loc>');
    expect(r.xml).toContain('<loc>https://a.it/citt%C3%A0</loc>');
    expect(r.xml).not.toContain('<y>');
  });
  it('segnala righe non assolute, schema errato, non valide', () => {
    const r = buildSitemap('/pagina\nwww.a.it/x\nftp://a.it/f\nhttp://\nhttps://a.it/ok', noOpts);
    expect(codes(r.issues)).toEqual(['notAbsolute', 'notAbsolute', 'badScheme', 'badUrl']);
    expect(r.issues.map((i) => i.line)).toEqual([1, 2, 3, 4]);
    expect(r.count).toBe(1);
  });
  it('duplicati (anche con #), altri domini, commenti', () => {
    const r = buildSitemap('# elenco\nhttps://a.it/x\nhttps://a.it/x#top\nhttps://b.it/y', noOpts);
    expect(codes(r.issues)).toEqual(['fragment', 'duplicate', 'otherHost']);
    expect(r.count).toBe(2);
    expect(r.xml).not.toContain('#');
  });
  it('URL oltre 2048 caratteri', () => {
    const r = buildSitemap('https://a.it/' + 'x'.repeat(2100), noOpts);
    expect(codes(r.issues)).toEqual(['tooLong']);
    expect(r.count).toBe(0);
  });
  it('oltre 50.000 URL: tronca e segnala', () => {
    const text = Array.from({ length: MAX_SITEMAP_URLS + 5 }, (_, i) => `https://a.it/${i}`).join('\n');
    const r = buildSitemap(text, noOpts);
    expect(r.count).toBe(MAX_SITEMAP_URLS);
    expect(codes(r.issues)).toEqual(['tooMany']);
    expect(r.issues[0].value).toBe(String(MAX_SITEMAP_URLS + 5));
    expect(buildSitemap(text.split('\n').slice(0, MAX_SITEMAP_URLS).join('\n'), noOpts).issues).toEqual([]);
  });
  it('gestisce fine riga Windows', () => {
    expect(buildSitemap('https://a.it/1\r\nhttps://a.it/2\r\n', noOpts).count).toBe(2);
  });
});
