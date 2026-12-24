// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  EMPTY_META, absoluteUrl, buildMetaTags, charCount, checkMeta, escapeHtml, isColor, isLocale, robotsContent, truncate, twitterHandle,
  type MetaInput,
} from './meta-tag-generator';

const meta = (over: Partial<MetaInput> = {}): MetaInput => ({ ...EMPTY_META, ...over });
const codes = (m: MetaInput) => checkMeta(m).map((i) => i.code);

describe('meta-tag-generator', () => {
  it('fa l\'escape di tutti i caratteri significativi', () => {
    expect(escapeHtml(`a & <b> "c" 'd'`)).toBe('a &amp; &lt;b&gt; &quot;c&quot; &#39;d&#39;');
  });

  it('non lascia uscire dal tag o dall\'attributo un testo ostile', () => {
    const html = buildMetaTags(meta({ title: '</title><script>x</script>', description: '"><img src=x>' }));
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;x&lt;/script&gt;</title>');
    expect(html).toContain('content="&quot;&gt;&lt;img src=x&gt;"');
  });

  it('genera canonical, Open Graph e Twitter dai campi', () => {
    const html = buildMetaTags(
      meta({ title: 'Pane', description: 'Ricetta', url: 'https://example.com/pane?a=1&b=2', image: 'https://example.com/p.jpg', imageAlt: 'Una pagnotta', siteName: 'Forno', locale: 'it_IT', twitterSite: 'forno' }),
    );
    expect(html).toContain('<link rel="canonical" href="https://example.com/pane?a=1&amp;b=2">');
    expect(html).toContain('<meta property="og:title" content="Pane">');
    expect(html).toContain('<meta property="og:site_name" content="Forno">');
    expect(html).toContain('<meta property="og:locale" content="it_IT">');
    expect(html).toContain('<meta property="og:image:alt" content="Una pagnotta">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toContain('<meta name="twitter:site" content="@forno">');
  });

  it('salta i valori vuoti o non validi', () => {
    const html = buildMetaTags(meta({ url: 'javascript:alert(1)', image: '/relativa.png', imageAlt: 'x', locale: 'italiano', themeLight: '"><', basics: false }));
    expect(html).not.toMatch(/canonical|og:url|og:image|og:locale|theme-color|<title>|charset|description/);
    expect(html).toContain('<meta name="robots" content="index, follow">');
  });

  it('scrive theme-color con la media query solo se i colori sono due', () => {
    expect(buildMetaTags(meta({ themeLight: '#fff' }))).toContain('<meta name="theme-color" content="#fff">');
    const both = buildMetaTags(meta({ themeLight: '#fff', themeDark: '#000' }));
    expect(both).toContain('media="(prefers-color-scheme: light)" content="#fff"');
    expect(both).toContain('media="(prefers-color-scheme: dark)" content="#000"');
  });

  it('compone la direttiva robots', () => {
    expect(robotsContent(meta({ index: false, follow: false, noarchive: true, nosnippet: true, largePreview: true }))).toBe(
      'noindex, nofollow, noarchive, nosnippet, max-image-preview:large',
    );
  });

  it('conta i caratteri visibili e normalizza gli spazi', () => {
    expect(charCount('  a \n  b  ')).toBe(3);
    expect(charCount('😀😀')).toBe(2);
  });

  it('segnala lunghezze e valori mancanti', () => {
    expect(codes(meta())).toEqual(['titleMissing', 'descMissing']);
    expect(codes(meta({ title: 'x'.repeat(60), description: 'y'.repeat(70) }))).toEqual([]);
    expect(codes(meta({ title: 'x'.repeat(61), description: 'y'.repeat(161) }))).toEqual(['titleLong', 'descLong']);
    expect(codes(meta({ title: 't', description: 'y'.repeat(69) }))).toEqual(['descShort']);
  });

  it('segnala i campi non validi', () => {
    const m = meta({ title: 't', description: 'y'.repeat(100), url: 'ftp://a', image: 'foto.png', locale: 'it-IT', twitterSite: '@nome troppo lungo', themeLight: '#12', themeDark: 'url(x)' });
    expect(codes(m)).toEqual(['urlInvalid', 'imageInvalid', 'localeInvalid', 'twitterInvalid', 'themeLightInvalid', 'themeDarkInvalid']);
    expect(codes(meta({ title: 't', description: 'y'.repeat(100), image: 'https://a.it/i.png', index: false, url: 'https://a.it/' }))).toEqual(['altMissing', 'noindexCanonical']);
  });

  it('valida indirizzi, colori, lingua e nome utente', () => {
    expect(absoluteUrl(' https://esempio.it/a ')?.hostname).toBe('esempio.it');
    expect(absoluteUrl('https://')).toBeNull();
    expect(absoluteUrl('https://a b')).toBeNull();
    for (const c of ['#abc', '#a1b2c3', '#a1b2c3d4', 'rebeccapurple', 'rgb(1, 2, 3)', 'hsl(120deg 50% 50%)']) expect(isColor(c), c).toBe(true);
    for (const c of ['#abcde', '12px', 'var(--x)', '']) expect(isColor(c), c).toBe(false);
    expect(isLocale('en_GB')).toBe(true);
    expect(isLocale('en_gb')).toBe(false);
    expect(twitterHandle('@rr_studio')).toBe('@rr_studio');
    expect(twitterHandle('a-b')).toBeNull();
  });

  it('taglia il testo dell\'anteprima', () => {
    expect(truncate('abcdef', 6)).toBe('abcdef');
    expect(truncate('abcdefg', 6)).toBe('abcde…');
  });
});
